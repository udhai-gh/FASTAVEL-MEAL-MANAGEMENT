from datetime import date
import base64
import hashlib
import io
import secrets

import qrcode
from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.meal import (
    MEAL_LABELS,
    MEAL_ORDER,
    WEEKDAY_NAMES,
    DateMealMenu,
    MealCollection,
    MealSession,
    MealToken,
    MealTransaction,
    MealTransactionStatus,
    TokenStatus,
    WeeklyMenuEntry,
)
from app.models.server import FoodServer
from app.models.student import FoodCategory, Student
from app.repositories.audit_repo import AuditRepository
from app.repositories.meal_repo import MealRepository
from app.utils.time_utils import (
    combine_kolkata,
    ensure_aware,
    format_time_12h,
    format_time_24h,
    now_kolkata,
    today_kolkata,
)


def _qr_to_base64_png(data: str) -> str:
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="#ffffff")
    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    return f"data:image/png;base64,{base64.b64encode(buffer.read()).decode('utf-8')}"


def _menu_for_category(session: MealSession, food_category: str) -> str:
    if food_category == FoodCategory.NON_VEG.value:
        return session.non_veg_menu or session.veg_menu or "Standard Non-Veg Meal"
    return session.veg_menu or "Standard Veg Meal"


def _resolve_regular_dish(cell: WeeklyMenuEntry | None) -> str:
    if not cell:
        return ""
    return (cell.regular_dish or cell.veg_dish or cell.non_veg_dish or "").strip()


def _resolve_category_special_dishes(cell: WeeklyMenuEntry | None) -> tuple[str, str]:
    """Return (veg_special_dish, non_veg_special_dish) without cross-leaking categories.
    Snacks never have special dishes or QR tokens.
    """
    if not cell or cell.meal_type == "SNACKS":
        return ("", "")
    veg_sp = (cell.veg_special_dish or "").strip()
    non_veg_sp = (cell.non_veg_special_dish or "").strip()
    if not veg_sp and not non_veg_sp and cell.special_dish_available and (cell.special_dish or "").strip():
        legacy = cell.special_dish.strip()
        return (legacy, legacy)
    return (veg_sp, non_veg_sp)


def _resolve_student_special_dish(cell: WeeklyMenuEntry | None, food_category: str) -> str:
    veg_sp, non_veg_sp = _resolve_category_special_dishes(cell)
    return non_veg_sp if food_category == FoodCategory.NON_VEG.value else veg_sp


class MealService:
    @staticmethod
    def get_student_meals_dashboard(db: Session, student: Student) -> dict:
        today = today_kolkata()
        now_dt = now_kolkata()
        now_t = now_dt.timetz().replace(tzinfo=None)
        sessions = MealRepository.ensure_sessions_for_date(db, today, catering_id=student.catering_id)
        tx_by_meal = MealRepository.ensure_student_transactions_for_date(
            db, student.id, today, catering_id=student.catering_id
        )
        WeeklyMenuEntry.__table__.create(bind=db.get_bind(), checkfirst=True)

        has_published_timetable = (
            db.scalar(
                select(WeeklyMenuEntry.id)
                .where(
                    WeeklyMenuEntry.catering_id == student.catering_id,
                    WeeklyMenuEntry.is_published.is_(True),
                )
                .limit(1)
            )
            is not None
        )
        today_weekly_entries = {
            e.meal_type: e
            for e in db.scalars(
                select(WeeklyMenuEntry).where(
                    WeeklyMenuEntry.catering_id == student.catering_id,
                    WeeklyMenuEntry.day_of_week == today.weekday(),
                    WeeklyMenuEntry.is_published.is_(True),
                )
            ).all()
        }

        cards = []
        for s in sessions:
            label = MEAL_LABELS.get(s.meal_type, s.meal_type.title())
            collection = MealRepository.get_collection(db, student.id, s.id)
            tx = tx_by_meal.get(s.id)
            is_received = bool(
                collection is not None
                or (tx is not None and tx.collection_status == MealTransactionStatus.RECEIVED.value)
            )
            collected_ts = (
                collection.collected_at
                if collection
                else (tx.collected_at if tx and is_received else None)
            )
            active_token = None if is_received else MealRepository.get_active_token(db, student.id, s.id)

            timing_display = f"{format_time_12h(s.start_time)} – {format_time_12h(s.end_time)}"
            expires_dt = combine_kolkata(today, s.end_time)

            weekly_cell = today_weekly_entries.get(s.meal_type)
            if has_published_timetable:
                raw_dish = (
                    (weekly_cell.regular_dish or weekly_cell.veg_dish or weekly_cell.non_veg_dish or "").strip()
                    if weekly_cell
                    else ""
                )
                is_meal_scheduled = bool(raw_dish)
                assigned_menu = raw_dish or "Not scheduled"
                special_dish = _resolve_student_special_dish(weekly_cell, student.food_category)
                special_dish_available = bool(special_dish)
            else:
                is_meal_scheduled = True
                assigned_menu = _menu_for_category(s, student.food_category)
                special_dish = ""
                special_dish_available = False

            if is_received:
                availability = "RECEIVED"
                collection_status = "RECEIVED"
                can_generate = False
                status_label = "Received"
                if collected_ts:
                    collected_aware = ensure_aware(collected_ts)
                    next_text = f"Collected at {format_time_12h(collected_aware.timetz().replace(tzinfo=None))}"
                else:
                    next_text = "Collected"
            elif not s.is_enabled:
                availability = "DISABLED"
                collection_status = "DISABLED"
                can_generate = False
                status_label = "Disabled"
                next_text = "Session currently disabled by Admin"
            elif not is_meal_scheduled:
                availability = "NOT_AVAILABLE"
                collection_status = "NOT_SCHEDULED"
                can_generate = False
                status_label = "Not Scheduled"
                next_text = "Not scheduled for today"
            elif now_t < s.start_time:
                availability = "NOT_AVAILABLE"
                collection_status = "NOT_AVAILABLE"
                can_generate = False
                status_label = "Not Available"
                next_text = (
                    f"Snacks QR Available at {format_time_12h(s.start_time)}"
                    if s.meal_type == "SNACKS"
                    else f"Next available at {format_time_12h(s.start_time)}"
                )
            elif s.start_time <= now_t <= s.end_time:
                availability = "AVAILABLE"
                collection_status = "ACTIVE_QR" if active_token else "PENDING"
                snacks_qr_eligible = s.meal_type == "SNACKS" and is_meal_scheduled
                can_generate = bool(student.is_active) and (special_dish_available or snacks_qr_eligible)
                status_label = "Available"
                next_text = f"Open until {format_time_12h(s.end_time)}"
            else:
                availability = "EXPIRED"
                collection_status = "EXPIRED"
                can_generate = False
                active_token = None
                status_label = "Expired"
                next_text = (
                    "Snacks QR Expired"
                    if s.meal_type == "SNACKS"
                    else f"Expired • Next available tomorrow at {format_time_12h(s.start_time)}"
                )

            cards.append(
                {
                    "meal_type": s.meal_type,
                    "meal_label": label,
                    "session_id": s.id,
                    "session_date": str(s.session_date),
                    "start_time": format_time_24h(s.start_time),
                    "end_time": format_time_24h(s.end_time),
                    "timing_display": timing_display,
                    "is_enabled": s.is_enabled,
                    "veg_menu": s.veg_menu,
                    "non_veg_menu": s.non_veg_menu,
                    "assigned_menu": assigned_menu,
                    "special_dish": special_dish,
                    "special_dish_available": special_dish_available,
                    "availability": availability,
                    "collection_status": collection_status,
                    "can_generate_qr": can_generate,
                    "status_label": status_label,
                    "next_available_text": next_text,
                    "collected_at": ensure_aware(collected_ts).isoformat() if collected_ts else None,
                    "session_expires_at": expires_dt.isoformat(),
                    "active_token": (
                        {
                            "token_id": active_token.id,
                            "expires_at": ensure_aware(active_token.expires_at).isoformat(),
                            "generated_at": ensure_aware(active_token.generated_at).isoformat(),
                        }
                        if active_token
                        else None
                    ),
                }
            )

        return {
            "student_id": student.student_id,
            "date": str(today),
            "server_time_ist": now_dt.isoformat(),
            "timezone": "Asia/Kolkata",
            "meals": cards,
        }

    @staticmethod
    def generate_meal_qr(
        db: Session, student: Student, meal_type: str, user_id: int, ip_address: str | None
    ) -> dict:
        meal_type = meal_type.upper().strip()
        if meal_type not in MEAL_ORDER:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_MEAL_TYPE", "message": "Invalid meal type specified."},
            )

        meal_label = MEAL_LABELS[meal_type]
        if not student.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Student account is inactive."},
            )

        today = today_kolkata()
        now_dt = now_kolkata()
        now_t = now_dt.timetz().replace(tzinfo=None)
        session = MealRepository.get_session(db, today, meal_type, catering_id=student.catering_id)

        if not session or not session.is_enabled:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "SESSION_DISABLED", "message": f"{meal_label} session is currently disabled."},
            )

        WeeklyMenuEntry.__table__.create(bind=db.get_bind(), checkfirst=True)
        weekly_cell = db.scalar(
            select(WeeklyMenuEntry).where(
                WeeklyMenuEntry.catering_id == student.catering_id,
                WeeklyMenuEntry.day_of_week == today.weekday(),
                WeeklyMenuEntry.meal_type == meal_type,
                WeeklyMenuEntry.is_published.is_(True),
            )
        )
        if meal_type == "SNACKS":
            special_dish_name = _resolve_regular_dish(weekly_cell)
            if not weekly_cell or not special_dish_name:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "MEAL_NOT_SCHEDULED",
                        "message": "Snacks is not scheduled for today.",
                    },
                )
        else:
            special_dish_name = _resolve_student_special_dish(weekly_cell, student.food_category)
            if not weekly_cell or not special_dish_name:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "SPECIAL_DISH_NOT_AVAILABLE",
                        "message": f"No Special Dish available for your food preference in {meal_label}. Regular dishes do not generate QR tokens.",
                    },
                )

        # Already collected check
        existing = MealRepository.get_collection(db, student.id, session.id)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "MEAL_ALREADY_RECEIVED",
                    "message": f"{meal_label} Already Received. Duplicate Collection Not Allowed.",
                },
            )

        # Strict meal window check (no future generation, no expired generation)
        if now_t < session.start_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "SESSION_NOT_STARTED",
                    "message": f"{meal_label} is not available yet. Next available at {format_time_12h(session.start_time)}.",
                },
            )
        if now_t > session.end_time:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={
                    "code": "SESSION_EXPIRED",
                    "message": f"{meal_label} timing ended at {format_time_12h(session.end_time)}. QR code has expired.",
                },
            )

        expires_at = combine_kolkata(today, session.end_time)
        token, raw_token = MealRepository.create_token(
            db, student.id, session.id, expires_at, catering_id=student.catering_id
        )
        token.special_dish_name = special_dish_name
        db.commit()

        AuditRepository.log(
            db=db,
            action="MEAL_QR_GENERATED",
            user_id=user_id,
            entity_type="MealToken",
            entity_id=str(token.id),
            ip_address=ip_address,
            metadata={"meal_type": meal_type, "student_id": student.student_id},
        )

        return {
            "token_id": token.id,
            "raw_token": raw_token,
            "qr_image": _qr_to_base64_png(raw_token),
            "meal_type": meal_type,
            "meal_label": meal_label,
            "food_category": student.food_category,
            "profile_photo_url": student.profile_photo_url,
            "session_date": str(today),
            "timing_display": f"{format_time_12h(session.start_time)} – {format_time_12h(session.end_time)}",
            "expires_at": ensure_aware(token.expires_at).isoformat(),
            "generated_at": ensure_aware(token.generated_at).isoformat(),
        }

    @staticmethod
    def _validate_token_for_serving(
        db: Session, token: MealToken | None, server: FoodServer, user_id: int, ip_address: str | None, raw_prefix: str = ""
    ) -> tuple[MealToken, Student, MealSession]:
        def reject(code: str, http_status: int, message: str, tok: MealToken | None = None):
            AuditRepository.log_rejected(
                db=db,
                reason=code,
                detail=message,
                token_id=tok.id if tok else None,
                student_id=tok.student_id if tok else None,
                server_id=server.id,
                meal_type=tok.session.meal_type if tok and tok.session else None,
                ip_address=ip_address,
            )
            AuditRepository.log(
                db=db,
                action="QR_SCAN_REJECTED",
                user_id=user_id,
                ip_address=ip_address,
                metadata={"code": code, "prefix": raw_prefix},
            )
            raise HTTPException(status_code=http_status, detail={"code": code, "message": message})

        # 2. QR code is authentic
        if not token:
            reject("INVALID_TOKEN", status.HTTP_404_NOT_FOUND, "Invalid QR Code. Token does not exist.")

        student = token.student
        session = token.session

        if student and student.catering_id != server.catering_id:
            reject(
                "CATERING_MISMATCH",
                status.HTTP_403_FORBIDDEN,
                "This QR code belongs to a different catering company and cannot be scanned here.",
                token,
            )

        # 1. Student account is active
        if not student or not student.is_active or not student.user.is_active:
            reject("STUDENT_INACTIVE", status.HTTP_403_FORBIDDEN, "Student account is inactive or suspended.", token)

        # 6. Student has not already collected that meal (check USED / collection / transaction before expiry)
        existing_collection = MealRepository.get_collection(db, student.id, session.id)
        existing_tx = MealRepository.get_student_transaction(db, student.id, session.id, session.session_date)
        if (
            token.status == TokenStatus.USED.value
            or existing_collection is not None
            or (existing_tx is not None and existing_tx.collection_status == MealTransactionStatus.RECEIVED.value)
        ):
            reject(
                "MEAL_ALREADY_RECEIVED",
                status.HTTP_409_CONFLICT,
                "Meal Already Received. Duplicate Collection Not Allowed.",
                token,
            )

        if token.status == TokenStatus.REVOKED.value:
            reject(
                "TOKEN_REVOKED",
                status.HTTP_400_BAD_REQUEST,
                "This QR code was replaced by a newer QR code. Please scan the latest QR.",
                token,
            )

        today = today_kolkata()
        now_dt = now_kolkata()
        now_t = now_dt.timetz().replace(tzinfo=None)

        # 4. QR code is valid for current date & 5b. not expired
        if (
            session.session_date != today
            or token.status == TokenStatus.EXPIRED.value
            or ensure_aware(token.expires_at) < now_dt
            or now_t > session.end_time
        ):
            if token.status == TokenStatus.ACTIVE.value:
                token.status = TokenStatus.EXPIRED.value
                db.commit()
            reject(
                "QR_EXPIRED",
                status.HTTP_410_GONE,
                "This QR Code has expired",
                token,
            )

        # 3 & 5. QR code belongs to the correct active meal session right now
        if not session.is_enabled or not (session.start_time <= now_t <= session.end_time):
            reject(
                "INVALID_MEAL_SESSION",
                status.HTTP_400_BAD_REQUEST,
                "Invalid Meal Token. This QR Code Is Not Valid For The Current Meal.",
                token,
            )

        # 7. Student is eligible for selected food category
        if student.food_category not in (FoodCategory.VEG.value, FoodCategory.NON_VEG.value):
            reject("INVALID_FOOD_CATEGORY", status.HTTP_400_BAD_REQUEST, "Student food category is not configured.", token)

        return token, student, session

    @staticmethod
    def verify_qr(
        db: Session, raw_token: str, server: FoodServer, user_id: int, ip_address: str | None
    ) -> dict:
        clean = raw_token.strip()
        token_hash = hashlib.sha256(clean.encode("utf-8")).hexdigest()
        token = MealRepository.get_token_by_hash(db, token_hash)

        token, student, session = MealService._validate_token_for_serving(
            db, token, server, user_id, ip_address, raw_prefix=clean[:12]
        )

        meal_label = MEAL_LABELS.get(session.meal_type, session.meal_type.title())
        AuditRepository.log(
            db=db,
            action="QR_VERIFIED",
            user_id=user_id,
            entity_type="MealToken",
            entity_id=str(token.id),
            ip_address=ip_address,
            metadata={"student_id": student.student_id, "meal_type": session.meal_type},
        )

        return {
            "token_id": token.id,
            "student_id": student.student_id,
            "student_name": student.name,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "food_category": student.food_category,
            "profile_photo_url": student.profile_photo_url,
            "meal_type": session.meal_type,
            "meal_label": meal_label,
            "timing_display": f"{format_time_12h(session.start_time)} – {format_time_12h(session.end_time)}",
            "menu_item": _menu_for_category(session, student.food_category),
            "session_date": str(session.session_date),
            "token_status": token.status,
        }

    @staticmethod
    def approve_qr(
        db: Session, token_id: int, server: FoodServer, user_id: int, ip_address: str | None
    ) -> dict:
        token = MealRepository.get_token_by_id(db, token_id)
        token, student, session = MealService._validate_token_for_serving(
            db, token, server, user_id, ip_address, raw_prefix=f"id:{token_id}"
        )

        meal_label = MEAL_LABELS.get(session.meal_type, session.meal_type.title())
        now_dt = now_kolkata()

        # Ensure student-specific transaction exists for (student_id, meal_id, meal_date)
        MealRepository.ensure_student_transactions_for_date(
            db, student.id, session.session_date, catering_id=student.catering_id
        )

        try:
            # Atomic conditional token update
            res = db.execute(
                update(MealToken)
                .where(MealToken.id == token.id, MealToken.status == TokenStatus.ACTIVE.value)
                .values(
                    status=TokenStatus.USED.value,
                    used_at=now_dt,
                    used_by_server_id=server.id,
                )
            )
            if res.rowcount != 1:
                db.rollback()
                raise IntegrityError("Concurrent token usage", params=None, orig=Exception("Already used"))

            # Atomic student-specific transaction update (ONLY this student, meal, and date)
            tx_res = db.execute(
                update(MealTransaction)
                .where(
                    MealTransaction.student_id == student.id,
                    MealTransaction.meal_id == session.id,
                    MealTransaction.meal_date == session.session_date,
                    MealTransaction.collection_status == MealTransactionStatus.NOT_RECEIVED.value,
                )
                .values(
                    collection_status=MealTransactionStatus.RECEIVED.value,
                    collected_at=now_dt,
                    server_id=server.id,
                )
            )
            if tx_res.rowcount != 1:
                db.rollback()
                raise IntegrityError("Already received", params=None, orig=Exception("Duplicate meal transaction"))

            collection = MealCollection(
                catering_id=student.catering_id,
                student_id=student.id,
                meal_session_id=session.id,
                meal_type=session.meal_type,
                food_category=student.food_category,
                token_id=token.id,
                server_id=server.id,
                collected_at=now_dt,
            )
            db.add(collection)
            db.commit()
            db.refresh(collection)
        except IntegrityError:
            db.rollback()
            AuditRepository.log_rejected(
                db=db,
                reason="MEAL_ALREADY_RECEIVED",
                detail="Concurrent or duplicate meal redemption blocked by DB constraint.",
                token_id=token.id,
                student_id=student.id,
                server_id=server.id,
                meal_type=session.meal_type,
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "MEAL_ALREADY_RECEIVED",
                    "message": "Meal Already Received. Duplicate Collection Not Allowed.",
                },
            )

        AuditRepository.log(
            db=db,
            action="MEAL_APPROVED",
            user_id=user_id,
            entity_type="MealCollection",
            entity_id=str(collection.id),
            ip_address=ip_address,
            metadata={
                "student_id": student.student_id,
                "meal_type": session.meal_type,
                "food_category": student.food_category,
                "server_code": server.server_code,
            },
        )

        return {
            "collection_id": collection.id,
            "student_id": student.student_id,
            "student_name": student.name,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "food_category": student.food_category,
            "profile_photo_url": student.profile_photo_url,
            "meal_type": session.meal_type,
            "meal_label": meal_label,
            "menu_item": _menu_for_category(session, student.food_category),
            "collected_at": ensure_aware(collection.collected_at).isoformat(),
            "server_name": server.name,
            "message": f"{meal_label} Received Successfully",
        }

    @staticmethod
    def get_admin_weekly_timetable(db: Session, catering_id: int = 1) -> dict:
        entries = MealRepository.ensure_weekly_menu_entries(db, catering_id=catering_id)
        by_key = {(e.day_of_week, e.meal_type): e for e in entries}
        any_published = any(e.is_published for e in entries)
        latest_pub = max(
            (ensure_aware(e.published_at) for e in entries if e.published_at),
            default=None,
        )
        days = []
        for day_idx, day_name in WEEKDAY_NAMES:
            meals_map = {}
            for meal_type in MEAL_ORDER:
                cell = by_key[(day_idx, meal_type)]
                reg_dish = _resolve_regular_dish(cell)
                veg_sp, non_veg_sp = _resolve_category_special_dishes(cell)
                meals_map[meal_type] = {
                    "day_of_week": day_idx,
                    "meal_type": meal_type,
                    "meal_label": MEAL_LABELS.get(meal_type, meal_type.title()),
                    "regular_dish": reg_dish,
                    "veg_dish": reg_dish or cell.veg_dish,
                    "non_veg_dish": reg_dish or cell.non_veg_dish,
                    "veg_special_dish": veg_sp,
                    "non_veg_special_dish": non_veg_sp,
                    "special_dish": veg_sp or non_veg_sp,
                    "special_dish_available": bool(veg_sp or non_veg_sp),
                    "is_published": cell.is_published,
                }
            days.append(
                {
                    "day_of_week": day_idx,
                    "day_name": day_name,
                    "meals": meals_map,
                }
            )
        return {
            "is_published": any_published,
            "published_at": latest_pub.isoformat() if latest_pub else None,
            "days": days,
        }

    @staticmethod
    def save_weekly_timetable(
        db: Session,
        entries: list,
        publish: bool,
        admin_user_id: int,
        catering_id: int = 1,
    ) -> dict:
        existing = {
            (e.day_of_week, e.meal_type): e
            for e in MealRepository.ensure_weekly_menu_entries(db, catering_id=catering_id)
        }
        now_dt = now_kolkata()
        for item in entries:
            cell = existing.get((item.day_of_week, item.meal_type))
            if not cell:
                cell = WeeklyMenuEntry(
                    day_of_week=item.day_of_week,
                    meal_type=item.meal_type,
                )
                db.add(cell)
                existing[(item.day_of_week, item.meal_type)] = cell
            reg_dish = (getattr(item, "regular_dish", "") or "").strip()
            if not reg_dish:
                reg_dish = (item.veg_dish or item.non_veg_dish or "").strip()
            cell.regular_dish = reg_dish
            cell.veg_dish = reg_dish
            cell.non_veg_dish = reg_dish

            if item.meal_type == "SNACKS":
                veg_sp = ""
                non_veg_sp = ""
            else:
                veg_sp = (getattr(item, "veg_special_dish", "") or "").strip()
                non_veg_sp = (getattr(item, "non_veg_special_dish", "") or "").strip()
                legacy_sp = (getattr(item, "special_dish", "") or "").strip()
                legacy_avail = bool(getattr(item, "special_dish_available", False))
                if not veg_sp and not non_veg_sp and legacy_avail and legacy_sp:
                    veg_sp = legacy_sp
                    non_veg_sp = legacy_sp

            cell.veg_special_dish = veg_sp
            cell.non_veg_special_dish = non_veg_sp
            cell.special_dish = veg_sp or non_veg_sp
            cell.special_dish_available = bool(veg_sp or non_veg_sp)
            cell.updated_at = now_dt

        if publish:
            for cell in existing.values():
                cell.is_published = True
                cell.published_at = now_dt

            # Sync today's MealSession menus with today's published timetable entries
            today = today_kolkata()
            today_sessions = MealRepository.ensure_sessions_for_date(db, today)
            for s in today_sessions:
                today_cell = existing.get((today.weekday(), s.meal_type))
                if today_cell:
                    s.veg_menu = today_cell.veg_dish
                    s.non_veg_menu = today_cell.non_veg_dish

        db.commit()

        token_summary = {
            "generated_count": 0,
            "veg_generated_count": 0,
            "non_veg_generated_count": 0,
            "revoked_count": 0,
            "preserved_used_count": 0,
            "skipped_count": 0,
        }
        if publish:
            for item in entries:
                meal_date_str = getattr(item, "meal_date", None)
                if not meal_date_str:
                    continue
                saved_cell = existing.get((item.day_of_week, item.meal_type))
                if item.meal_type == "SNACKS":
                    snack_reg = _resolve_regular_dish(saved_cell)
                    veg_sp, non_veg_sp = snack_reg, snack_reg
                else:
                    veg_sp, non_veg_sp = _resolve_category_special_dishes(saved_cell)
                res = MealService._sync_special_dish_tokens_for_date_meal(
                    db=db,
                    meal_date_str=meal_date_str,
                    meal_type=item.meal_type,
                    veg_sp=veg_sp,
                    non_veg_sp=non_veg_sp,
                    admin_user_id=admin_user_id,
                    catering_id=catering_id,
                )
                for k in token_summary:
                    token_summary[k] += res[k]

        AuditRepository.log(
            db=db,
            action="WEEKLY_TIMETABLE_PUBLISHED" if publish else "WEEKLY_TIMETABLE_SAVED",
            user_id=admin_user_id,
            entity_type="WeeklyMenuEntry",
            entity_id="weekly",
            metadata={"published": publish, "updated_cells": len(entries), "token_summary": token_summary},
        )
        result = MealService.get_admin_weekly_timetable(db, catering_id=catering_id)
        result["token_summary"] = token_summary
        return result

    @staticmethod
    def _sync_special_dish_tokens_for_date_meal(
        db: Session,
        meal_date_str: str,
        meal_type: str,
        veg_sp: str,
        non_veg_sp: str,
        admin_user_id: int,
        catering_id: int = 1,
    ) -> dict:
        d = date.fromisoformat(meal_date_str)
        mt = meal_type.upper().strip()

        sessions = MealRepository.ensure_sessions_for_date(db, d, catering_id=catering_id)
        session = next((s for s in sessions if s.meal_type == mt), None)
        if not session:
            return {
                "generated_count": 0,
                "veg_generated_count": 0,
                "non_veg_generated_count": 0,
                "revoked_count": 0,
                "preserved_used_count": 0,
                "skipped_count": 0,
            }

        active_students = db.scalars(
            select(Student).where(
                Student.catering_id == catering_id,
                Student.is_active.is_(True),
                Student.account_status == "ACTIVE",
            )
        ).all()
        student_by_id = {st.id: st for st in active_students}

        session_tokens = db.scalars(
            select(MealToken).where(
                MealToken.meal_session_id == session.id,
                MealToken.status.in_([TokenStatus.ACTIVE.value, TokenStatus.USED.value]),
            )
        ).all()
        collection_student_ids = set(
            db.scalars(
                select(MealCollection.student_id).where(MealCollection.meal_session_id == session.id)
            ).all()
        )
        existing_tx_student_ids = set(
            db.scalars(
                select(MealTransaction.student_id).where(
                    MealTransaction.meal_id == session.id,
                    MealTransaction.meal_date == d,
                )
            ).all()
        )

        revoked_count = 0
        preserved_used_count = 0
        skipped_count = 0
        generated_count = 0
        veg_generated_count = 0
        non_veg_generated_count = 0

        active_tokens_by_student: dict[int, list[MealToken]] = {}
        used_student_ids: set[int] = set(collection_student_ids)

        for tok in session_tokens:
            if tok.status == TokenStatus.USED.value:
                used_student_ids.add(tok.student_id)
                preserved_used_count += 1
            elif tok.status == TokenStatus.ACTIVE.value:
                active_tokens_by_student.setdefault(tok.student_id, []).append(tok)

        # Revoke any ACTIVE tokens whose special dish no longer matches the student's category special dish
        for student_id, toks in active_tokens_by_student.items():
            st = student_by_id.get(student_id)
            target_special = (
                (non_veg_sp if st.food_category == FoodCategory.NON_VEG.value else veg_sp)
                if st
                else ""
            )
            for tok in toks:
                if not target_special or tok.special_dish_name != target_special:
                    tok.status = TokenStatus.REVOKED.value
                    revoked_count += 1

        expires_at = combine_kolkata(d, session.end_time)
        for st in active_students:
            target_special = non_veg_sp if st.food_category == FoodCategory.NON_VEG.value else veg_sp
            if not target_special:
                continue

            if st.id not in existing_tx_student_ids:
                db.add(
                    MealTransaction(
                        catering_id=catering_id,
                        student_id=st.id,
                        meal_id=session.id,
                        meal_type=mt,
                        meal_date=d,
                        collection_status=MealTransactionStatus.NOT_RECEIVED.value,
                    )
                )

            if st.id in used_student_ids:
                skipped_count += 1
                continue

            already_matching = any(
                t.status == TokenStatus.ACTIVE.value and t.special_dish_name == target_special
                for t in active_tokens_by_student.get(st.id, [])
            )
            if already_matching:
                skipped_count += 1
                continue

            raw_token = f"FST_{secrets.token_hex(32)}"
            token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
            db.add(
                MealToken(
                    catering_id=catering_id,
                    student_id=st.id,
                    meal_session_id=session.id,
                    token_hash=token_hash,
                    raw_token=raw_token,
                    special_dish_name=target_special,
                    status=TokenStatus.ACTIVE.value,
                    expires_at=expires_at,
                )
            )
            generated_count += 1
            if st.food_category == FoodCategory.NON_VEG.value:
                non_veg_generated_count += 1
            else:
                veg_generated_count += 1

        db.commit()

        if generated_count > 0 or revoked_count > 0:
            AuditRepository.log(
                db=db,
                action="ADMIN_TOKENS_AUTO_SYNCED",
                user_id=admin_user_id,
                entity_type="MealSession",
                entity_id=str(session.id),
                metadata={
                    "meal_date": meal_date_str,
                    "meal_type": mt,
                    "veg_special_dish": veg_sp,
                    "non_veg_special_dish": non_veg_sp,
                    "generated_count": generated_count,
                    "revoked_count": revoked_count,
                    "preserved_used_count": preserved_used_count,
                    "skipped_count": skipped_count,
                },
            )

        return {
            "generated_count": generated_count,
            "veg_generated_count": veg_generated_count,
            "non_veg_generated_count": non_veg_generated_count,
            "revoked_count": revoked_count,
            "preserved_used_count": preserved_used_count,
            "skipped_count": skipped_count,
        }

    @staticmethod
    def get_student_weekly_menu(db: Session, student: Student) -> dict:
        entries = MealRepository.ensure_weekly_menu_entries(db, catering_id=student.catering_id)
        by_key = {(e.day_of_week, e.meal_type): e for e in entries}
        any_published = any(e.is_published for e in entries)
        latest_pub = max(
            (ensure_aware(e.published_at) for e in entries if e.is_published and e.published_at),
            default=None,
        )
        today_weekday = today_kolkata().weekday()
        is_non_veg = student.food_category == FoodCategory.NON_VEG.value

        days = []
        for day_idx, day_name in WEEKDAY_NAMES:
            meals_map = {}
            for meal_type in MEAL_ORDER:
                cell = by_key[(day_idx, meal_type)]
                if cell.is_published:
                    raw = _resolve_regular_dish(cell)
                    sp = _resolve_student_special_dish(cell, student.food_category)
                    sp_avail = bool(sp)
                else:
                    raw = ""
                    sp = ""
                    sp_avail = False
                meals_map[meal_type] = {
                    "meal_type": meal_type,
                    "meal_label": MEAL_LABELS.get(meal_type, meal_type.title()),
                    "dish": raw if raw else "Not scheduled",
                    "regular_dish": raw,
                    "is_scheduled": bool(raw),
                    "special_dish": sp,
                    "special_dish_available": sp_avail,
                }
            days.append(
                {
                    "day_of_week": day_idx,
                    "day_name": day_name,
                    "is_today": day_idx == today_weekday,
                    "meals": meals_map,
                }
            )

        return {
            "food_category": student.food_category,
            "is_published": any_published,
            "published_at": latest_pub.isoformat() if latest_pub else None,
            "today_day_of_week": today_weekday,
            "days": days,
        }

    @staticmethod
    def list_date_meal_menus(
        db: Session, meal_date_str: str | None = None, catering_id: int = 1
    ) -> list[dict]:
        DateMealMenu.__table__.create(bind=db.get_bind(), checkfirst=True)
        stmt = select(DateMealMenu).where(DateMealMenu.catering_id == catering_id)
        if meal_date_str:
            stmt = stmt.where(DateMealMenu.meal_date == date.fromisoformat(meal_date_str))
        rows = db.scalars(stmt.order_by(DateMealMenu.meal_date.asc(), DateMealMenu.meal_type.asc())).all()
        return [
            {
                "id": r.id,
                "meal_date": str(r.meal_date),
                "meal_type": r.meal_type,
                "meal_label": MEAL_LABELS.get(r.meal_type, r.meal_type.title()),
                "veg_dish": r.veg_dish,
                "non_veg_dish": r.non_veg_dish,
                "description": r.description,
                "updated_at": ensure_aware(r.updated_at).isoformat(),
            }
            for r in rows
        ]

    @staticmethod
    def create_date_meal_menu(
        db: Session,
        meal_date_str: str,
        meal_type: str,
        veg_dish: str,
        non_veg_dish: str,
        description: str,
        admin_user_id: int,
        catering_id: int = 1,
    ) -> dict:
        DateMealMenu.__table__.create(bind=db.get_bind(), checkfirst=True)
        d = date.fromisoformat(meal_date_str)
        mt = meal_type.upper().strip()
        existing = db.scalar(
            select(DateMealMenu).where(
                DateMealMenu.catering_id == catering_id,
                DateMealMenu.meal_date == d,
                DateMealMenu.meal_type == mt,
            )
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_MENU_ENTRY",
                    "message": f"A menu entry for {meal_date_str} ({MEAL_LABELS.get(mt, mt)}) already exists.",
                },
            )
        row = DateMealMenu(
            catering_id=catering_id,
            meal_date=d,
            meal_type=mt,
            veg_dish=veg_dish.strip(),
            non_veg_dish=non_veg_dish.strip(),
            description=description.strip(),
        )
        db.add(row)
        db.commit()
        db.refresh(row)

        AuditRepository.log(
            db=db,
            action="DATE_MEAL_MENU_CREATED",
            user_id=admin_user_id,
            entity_type="DateMealMenu",
            entity_id=str(row.id),
            metadata={"meal_date": meal_date_str, "meal_type": mt},
        )
        return {
            "id": row.id,
            "meal_date": str(row.meal_date),
            "meal_type": row.meal_type,
            "meal_label": MEAL_LABELS.get(row.meal_type, row.meal_type.title()),
            "veg_dish": row.veg_dish,
            "non_veg_dish": row.non_veg_dish,
            "description": row.description,
            "updated_at": ensure_aware(row.updated_at).isoformat(),
        }

    @staticmethod
    def update_date_meal_menu(
        db: Session,
        menu_id: int,
        meal_date_str: str,
        meal_type: str,
        veg_dish: str,
        non_veg_dish: str,
        description: str,
        admin_user_id: int,
        catering_id: int = 1,
    ) -> dict:
        DateMealMenu.__table__.create(bind=db.get_bind(), checkfirst=True)
        row = db.scalar(
            select(DateMealMenu).where(
                DateMealMenu.id == menu_id,
                DateMealMenu.catering_id == catering_id,
            )
        )
        if not row:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Menu entry not found."})

        d = date.fromisoformat(meal_date_str)
        mt = meal_type.upper().strip()
        conflict = db.scalar(
            select(DateMealMenu).where(
                DateMealMenu.catering_id == catering_id,
                DateMealMenu.meal_date == d,
                DateMealMenu.meal_type == mt,
                DateMealMenu.id != menu_id,
            )
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_MENU_ENTRY",
                    "message": f"Another menu entry for {meal_date_str} ({MEAL_LABELS.get(mt, mt)}) already exists.",
                },
            )

        row.meal_date = d
        row.meal_type = mt
        row.veg_dish = veg_dish.strip()
        row.non_veg_dish = non_veg_dish.strip()
        row.description = description.strip()
        row.updated_at = now_kolkata()
        db.commit()
        db.refresh(row)

        AuditRepository.log(
            db=db,
            action="DATE_MEAL_MENU_UPDATED",
            user_id=admin_user_id,
            entity_type="DateMealMenu",
            entity_id=str(row.id),
            metadata={"meal_date": meal_date_str, "meal_type": mt},
        )
        return {
            "id": row.id,
            "meal_date": str(row.meal_date),
            "meal_type": row.meal_type,
            "meal_label": MEAL_LABELS.get(row.meal_type, row.meal_type.title()),
            "veg_dish": row.veg_dish,
            "non_veg_dish": row.non_veg_dish,
            "description": row.description,
            "updated_at": ensure_aware(row.updated_at).isoformat(),
        }

    @staticmethod
    def delete_date_meal_menu(
        db: Session, menu_id: int, admin_user_id: int, catering_id: int = 1
    ) -> dict:
        DateMealMenu.__table__.create(bind=db.get_bind(), checkfirst=True)
        row = db.scalar(
            select(DateMealMenu).where(
                DateMealMenu.id == menu_id,
                DateMealMenu.catering_id == catering_id,
            )
        )
        if not row:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Menu entry not found."})
        info = {"id": row.id, "meal_date": str(row.meal_date), "meal_type": row.meal_type}
        db.delete(row)
        db.commit()
        AuditRepository.log(
            db=db,
            action="DATE_MEAL_MENU_DELETED",
            user_id=admin_user_id,
            entity_type="DateMealMenu",
            entity_id=str(menu_id),
            metadata=info,
        )
        return info

    @staticmethod
    def generate_tokens_for_date_meal(
        db: Session,
        meal_date_str: str,
        meal_type: str,
        admin_user_id: int,
        catering_id: int = 1,
    ) -> dict:
        d = date.fromisoformat(meal_date_str)
        mt = meal_type.upper().strip()
        if mt not in MEAL_ORDER:
            raise HTTPException(status_code=400, detail={"code": "INVALID_MEAL_TYPE", "message": "Invalid meal type."})

        sessions = MealRepository.ensure_sessions_for_date(db, d, catering_id=catering_id)
        session = next((s for s in sessions if s.meal_type == mt), None)
        if not session:
            raise HTTPException(status_code=404, detail={"code": "SESSION_NOT_FOUND", "message": "Meal session not found."})

        weekly_entry = db.scalar(
            select(WeeklyMenuEntry).where(
                WeeklyMenuEntry.catering_id == catering_id,
                WeeklyMenuEntry.day_of_week == d.weekday(),
                WeeklyMenuEntry.meal_type == mt,
                WeeklyMenuEntry.is_published.is_(True),
            )
        )
        veg_sp, non_veg_sp = _resolve_category_special_dishes(weekly_entry)
        if not weekly_entry or (not veg_sp and not non_veg_sp):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "SPECIAL_DISH_NOT_AVAILABLE",
                    "message": f"No Special Dish configured for {MEAL_LABELS.get(mt, mt)} on {meal_date_str}. Regular dishes never generate QR tokens.",
                },
            )

        active_students = db.scalars(
            select(Student).where(
                Student.catering_id == catering_id,
                Student.is_active.is_(True),
                Student.account_status == "ACTIVE",
            )
        ).all()

        existing_tokens = db.execute(
            select(MealToken.student_id, MealToken.special_dish_name).where(
                MealToken.meal_session_id == session.id,
                MealToken.status.in_([TokenStatus.ACTIVE.value, TokenStatus.USED.value]),
            )
        ).all()
        existing_token_pairs = {(row[0], row[1]) for row in existing_tokens}
        existing_collection_student_ids = set(
            db.scalars(
                select(MealCollection.student_id).where(MealCollection.meal_session_id == session.id)
            ).all()
        )
        existing_tx_student_ids = set(
            db.scalars(
                select(MealTransaction.student_id).where(
                    MealTransaction.meal_id == session.id,
                    MealTransaction.meal_date == d,
                )
            ).all()
        )

        expires_at = combine_kolkata(d, session.end_time)
        generated_count = 0
        veg_generated_count = 0
        non_veg_generated_count = 0
        skipped_count = 0

        for st in active_students:
            target_special = non_veg_sp if st.food_category == FoodCategory.NON_VEG.value else veg_sp
            if not target_special:
                continue

            if st.id not in existing_tx_student_ids:
                db.add(
                    MealTransaction(
                        catering_id=catering_id,
                        student_id=st.id,
                        meal_id=session.id,
                        meal_type=mt,
                        meal_date=d,
                        collection_status=MealTransactionStatus.NOT_RECEIVED.value,
                    )
                )
            if (st.id, target_special) in existing_token_pairs or st.id in existing_collection_student_ids:
                skipped_count += 1
                continue

            raw_token = f"FST_{secrets.token_hex(32)}"
            token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
            db.add(
                MealToken(
                    catering_id=catering_id,
                    student_id=st.id,
                    meal_session_id=session.id,
                    token_hash=token_hash,
                    raw_token=raw_token,
                    special_dish_name=target_special,
                    status=TokenStatus.ACTIVE.value,
                    expires_at=expires_at,
                )
            )
            generated_count += 1
            if st.food_category == FoodCategory.NON_VEG.value:
                non_veg_generated_count += 1
            else:
                veg_generated_count += 1

        db.commit()

        AuditRepository.log(
            db=db,
            action="ADMIN_TOKENS_GENERATED",
            user_id=admin_user_id,
            entity_type="MealSession",
            entity_id=str(session.id),
            metadata={
                "meal_date": meal_date_str,
                "meal_type": mt,
                "veg_special_dish": veg_sp,
                "non_veg_special_dish": non_veg_sp,
                "generated_count": generated_count,
                "veg_generated_count": veg_generated_count,
                "non_veg_generated_count": non_veg_generated_count,
                "skipped_count": skipped_count,
            },
        )

        special_summary = " / ".join(part for part in [veg_sp and f"Veg: {veg_sp}", non_veg_sp and f"Non-Veg: {non_veg_sp}"] if part)
        return {
            "meal_date": meal_date_str,
            "meal_type": mt,
            "meal_label": MEAL_LABELS.get(mt, mt.title()),
            "special_dish": special_summary,
            "veg_special_dish": veg_sp,
            "non_veg_special_dish": non_veg_sp,
            "session_id": session.id,
            "generated_count": generated_count,
            "veg_generated_count": veg_generated_count,
            "non_veg_generated_count": non_veg_generated_count,
            "skipped_count": skipped_count,
            "total_active_students": len(active_students),
        }

    @staticmethod
    def get_student_saved_menus(db: Session, student: Student) -> dict:
        DateMealMenu.__table__.create(bind=db.get_bind(), checkfirst=True)
        rows = db.scalars(
            select(DateMealMenu)
            .where(DateMealMenu.catering_id == student.catering_id)
            .order_by(DateMealMenu.meal_date.asc(), DateMealMenu.meal_type.asc())
        ).all()
        is_non_veg = student.food_category == FoodCategory.NON_VEG.value
        menus = []
        for r in rows:
            dish = (r.non_veg_dish if is_non_veg else r.veg_dish).strip()
            menus.append(
                {
                    "id": r.id,
                    "meal_date": str(r.meal_date),
                    "meal_type": r.meal_type,
                    "meal_label": MEAL_LABELS.get(r.meal_type, r.meal_type.title()),
                    "dish": dish or "Not scheduled",
                    "description": r.description,
                }
            )
        return {"food_category": student.food_category, "menus": menus}

    @staticmethod
    def get_student_tokens(db: Session, student: Student) -> list[dict]:
        today = today_kolkata()
        now_dt = now_kolkata()
        now_t = now_dt.timetz().replace(tzinfo=None)
        rows = db.execute(
            select(MealToken, MealSession)
            .join(MealSession, MealSession.id == MealToken.meal_session_id)
            .where(
                MealToken.student_id == student.id,
                MealToken.status.in_([TokenStatus.ACTIVE.value, TokenStatus.USED.value]),
            )
            .order_by(MealSession.session_date.asc(), MealSession.meal_type.asc())
        ).all()

        expired_any = False
        items = []
        for tok, sess in rows:
            is_expired = (
                tok.status == TokenStatus.ACTIVE.value
                and (
                    sess.session_date < today
                    or (sess.session_date == today and now_t > sess.end_time)
                    or ensure_aware(tok.expires_at) < now_dt
                )
            )
            if is_expired:
                tok.status = TokenStatus.EXPIRED.value
                expired_any = True
                continue
            items.append(
                {
                    "token_id": tok.id,
                    "meal_date": str(sess.session_date),
                    "meal_type": sess.meal_type,
                    "meal_label": MEAL_LABELS.get(sess.meal_type, sess.meal_type.title()),
                    "timing_display": f"{format_time_12h(sess.start_time)} – {format_time_12h(sess.end_time)}",
                    "food_category": student.food_category,
                    "special_dish_name": tok.special_dish_name,
                    "status": tok.status,
                    "raw_token": tok.raw_token,
                    "qr_image": _qr_to_base64_png(tok.raw_token) if tok.raw_token else None,
                    "expires_at": ensure_aware(tok.expires_at).isoformat(),
                    "generated_at": ensure_aware(tok.generated_at).isoformat(),
                    "used_at": ensure_aware(tok.used_at).isoformat() if tok.used_at else None,
                }
            )
        if expired_any:
            db.commit()
        return items

