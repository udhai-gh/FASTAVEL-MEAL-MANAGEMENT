import hashlib
import secrets
from datetime import date, datetime, time

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.meal import (
    MEAL_ORDER,
    WEEKDAY_NAMES,
    MealCollection,
    MealSession,
    MealSessionConfig,
    MealToken,
    MealTransaction,
    MealTransactionStatus,
    MealType,
    TokenStatus,
    WeeklyMenuEntry,
)
from app.models.student import Student
from app.utils.time_utils import (
    current_time_kolkata,
    ensure_aware,
    now_kolkata,
    today_kolkata,
)

DEFAULT_MEAL_CONFIGS = [
    {
        "meal_type": MealType.BREAKFAST.value,
        "display_name": "Breakfast",
        "start_time": time(7, 0),
        "end_time": time(9, 0),
        "is_enabled": True,
        "veg_menu": "Idli, Sambar, Coconut Chutney, Pongal, Tea/Coffee",
        "non_veg_menu": "Idli, Sambar, Boiled Egg, Omelette, Tea/Coffee",
    },
    {
        "meal_type": MealType.LUNCH.value,
        "display_name": "Lunch",
        "start_time": time(11, 45),
        "end_time": time(13, 30),
        "is_enabled": True,
        "veg_menu": "Steamed Rice, Dal Tadka, Veg Kurma, Rasam, Curd, Papad",
        "non_veg_menu": "Steamed Rice, Chicken Gravy, Dal, Rasam, Curd",
    },
    {
        "meal_type": MealType.SNACKS.value,
        "display_name": "Snacks",
        "start_time": time(16, 0),
        "end_time": time(18, 0),
        "is_enabled": True,
        "veg_menu": "Masala Sundal, Samosa, Mint Chutney, Tea/Milk",
        "non_veg_menu": "Egg Puff, Samosa, Mint Chutney, Tea/Milk",
    },
    {
        "meal_type": MealType.DINNER.value,
        "display_name": "Dinner",
        "start_time": time(19, 0),
        "end_time": time(21, 30),
        "is_enabled": True,
        "veg_menu": "Chapati, Paneer Butter Masala, Jeera Rice, Dal Fry",
        "non_veg_menu": "Chapati, Chicken Curry, Jeera Rice, Pepper Egg",
    },
]


class MealRepository:
    @staticmethod
    def ensure_default_configs(db: Session, catering_id: int = 1) -> list[MealSessionConfig]:
        existing = {
            c.meal_type: c
            for c in db.scalars(
                select(MealSessionConfig).where(MealSessionConfig.catering_id == catering_id)
            ).all()
        }
        created = False
        for cfg in DEFAULT_MEAL_CONFIGS:
            if cfg["meal_type"] not in existing:
                db.add(MealSessionConfig(catering_id=catering_id, **cfg))
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
        configs = list(
            db.scalars(
                select(MealSessionConfig).where(MealSessionConfig.catering_id == catering_id)
            ).all()
        )
        configs.sort(key=lambda c: MEAL_ORDER.index(c.meal_type))
        return configs

    @staticmethod
    def ensure_sessions_for_date(
        db: Session, target_date: date | None = None, catering_id: int = 1
    ) -> list[MealSession]:
        target_date = target_date or today_kolkata()
        configs = MealRepository.ensure_default_configs(db, catering_id=catering_id)
        existing = {
            s.meal_type: s
            for s in db.scalars(
                select(MealSession).where(
                    MealSession.catering_id == catering_id,
                    MealSession.session_date == target_date,
                )
            ).all()
        }
        created = False
        for cfg in configs:
            if cfg.meal_type not in existing:
                db.add(
                    MealSession(
                        catering_id=catering_id,
                        session_date=target_date,
                        meal_type=cfg.meal_type,
                        start_time=cfg.start_time,
                        end_time=cfg.end_time,
                        is_enabled=cfg.is_enabled,
                        veg_menu=cfg.veg_menu,
                        non_veg_menu=cfg.non_veg_menu,
                    )
                )
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()

        sessions = list(
            db.scalars(
                select(MealSession).where(
                    MealSession.catering_id == catering_id,
                    MealSession.session_date == target_date,
                )
            ).all()
        )
        sessions.sort(key=lambda s: MEAL_ORDER.index(s.meal_type))
        return sessions

    @staticmethod
    def get_session(
        db: Session, target_date: date, meal_type: str, catering_id: int = 1
    ) -> MealSession | None:
        MealRepository.ensure_sessions_for_date(db, target_date, catering_id=catering_id)
        return db.scalar(
            select(MealSession).where(
                MealSession.catering_id == catering_id,
                MealSession.session_date == target_date,
                MealSession.meal_type == meal_type,
            )
        )

    @staticmethod
    def get_active_sessions_now(db: Session, catering_id: int = 1) -> list[MealSession]:
        today = today_kolkata()
        now_t = current_time_kolkata()
        sessions = MealRepository.ensure_sessions_for_date(db, today, catering_id=catering_id)
        return [
            s
            for s in sessions
            if s.is_enabled and s.start_time <= now_t <= s.end_time
        ]

    @staticmethod
    def get_collection(db: Session, student_id: int, meal_session_id: int) -> MealCollection | None:
        return db.scalar(
            select(MealCollection).where(
                MealCollection.student_id == student_id,
                MealCollection.meal_session_id == meal_session_id,
            )
        )

    @staticmethod
    def get_active_token(db: Session, student_id: int, meal_session_id: int) -> MealToken | None:
        token = db.scalar(
            select(MealToken)
            .where(
                MealToken.student_id == student_id,
                MealToken.meal_session_id == meal_session_id,
                MealToken.status == TokenStatus.ACTIVE.value,
            )
            .order_by(MealToken.id.desc())
        )
        if token and ensure_aware(token.expires_at) < now_kolkata():
            token.status = TokenStatus.EXPIRED.value
            db.commit()
            return None
        return token

    @staticmethod
    def create_token(
        db: Session, student_id: int, meal_session_id: int, expires_at: datetime, catering_id: int = 1
    ) -> tuple[MealToken, str]:
        # Revoke any previously active unused token for this exact meal slot
        db.execute(
            update(MealToken)
            .where(
                MealToken.student_id == student_id,
                MealToken.meal_session_id == meal_session_id,
                MealToken.status == TokenStatus.ACTIVE.value,
            )
            .values(status=TokenStatus.REVOKED.value)
        )
        raw_token = f"FST_{secrets.token_hex(32)}"
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        token = MealToken(
            catering_id=catering_id,
            student_id=student_id,
            meal_session_id=meal_session_id,
            token_hash=token_hash,
            raw_token=raw_token,
            status=TokenStatus.ACTIVE.value,
            expires_at=expires_at,
        )
        db.add(token)
        db.commit()
        db.refresh(token)
        return token, raw_token

    @staticmethod
    def get_token_by_hash(db: Session, token_hash: str) -> MealToken | None:
        return db.scalar(select(MealToken).where(MealToken.token_hash == token_hash))

    @staticmethod
    def get_token_by_id(db: Session, token_id: int) -> MealToken | None:
        return db.scalar(select(MealToken).where(MealToken.id == token_id))

    @staticmethod
    def get_student_transaction(
        db: Session, student_id: int, meal_id: int, meal_date: date
    ) -> MealTransaction | None:
        return db.scalar(
            select(MealTransaction).where(
                MealTransaction.student_id == student_id,
                MealTransaction.meal_id == meal_id,
                MealTransaction.meal_date == meal_date,
            )
        )

    @staticmethod
    def ensure_student_transactions_for_date(
        db: Session, student_id: int, target_date: date | None = None, catering_id: int | None = None
    ) -> dict[int, MealTransaction]:
        """Ensure per-student MealTransaction rows exist for each session on target_date."""
        target_date = target_date or today_kolkata()
        if catering_id is None:
            st = db.scalar(select(Student).where(Student.id == student_id))
            catering_id = st.catering_id if st else 1
        sessions = MealRepository.ensure_sessions_for_date(db, target_date, catering_id=catering_id)
        existing_txs = {
            tx.meal_id: tx
            for tx in db.scalars(
                select(MealTransaction).where(
                    MealTransaction.student_id == student_id,
                    MealTransaction.meal_date == target_date,
                )
            ).all()
        }
        existing_cols = {
            c.meal_session_id: c
            for c in db.scalars(
                select(MealCollection).where(
                    MealCollection.student_id == student_id,
                    MealCollection.meal_session_id.in_([s.id for s in sessions]),
                )
            ).all()
        }
        created = False
        for s in sessions:
            if s.id not in existing_txs:
                col = existing_cols.get(s.id)
                db.add(
                    MealTransaction(
                        catering_id=catering_id,
                        student_id=student_id,
                        meal_id=s.id,
                        meal_type=s.meal_type,
                        meal_date=s.session_date,
                        collection_status=(
                            MealTransactionStatus.RECEIVED.value
                            if col
                            else MealTransactionStatus.NOT_RECEIVED.value
                        ),
                        collected_at=col.collected_at if col else None,
                        server_id=col.server_id if col else None,
                    )
                )
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()

        rows = db.scalars(
            select(MealTransaction).where(
                MealTransaction.student_id == student_id,
                MealTransaction.meal_date == target_date,
            )
        ).all()
        return {tx.meal_id: tx for tx in rows}

    @staticmethod
    def ensure_all_student_transactions_for_session(
        db: Session, session: MealSession
    ) -> list[MealTransaction]:
        """Ensure every active student in the session's catering has an independent MealTransaction row for this session."""
        active_students = list(
            db.scalars(
                select(Student)
                .where(Student.catering_id == session.catering_id, Student.is_active.is_(True))
                .order_by(Student.student_id.asc())
            ).all()
        )
        existing_txs = {
            tx.student_id: tx
            for tx in db.scalars(
                select(MealTransaction).where(
                    MealTransaction.meal_id == session.id,
                    MealTransaction.meal_date == session.session_date,
                )
            ).all()
        }
        existing_cols = {
            c.student_id: c
            for c in db.scalars(
                select(MealCollection).where(MealCollection.meal_session_id == session.id)
            ).all()
        }
        created = False
        for st in active_students:
            if st.id not in existing_txs:
                col = existing_cols.get(st.id)
                db.add(
                    MealTransaction(
                        catering_id=session.catering_id,
                        student_id=st.id,
                        meal_id=session.id,
                        meal_type=session.meal_type,
                        meal_date=session.session_date,
                        collection_status=(
                            MealTransactionStatus.RECEIVED.value
                            if col
                            else MealTransactionStatus.NOT_RECEIVED.value
                        ),
                        collected_at=col.collected_at if col else None,
                        server_id=col.server_id if col else None,
                    )
                )
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()

        return list(
            db.scalars(
                select(MealTransaction)
                .join(Student)
                .where(
                    MealTransaction.meal_id == session.id,
                    MealTransaction.meal_date == session.session_date,
                    Student.is_active.is_(True),
                )
                .order_by(Student.student_id.asc())
            ).all()
        )

    @staticmethod
    def ensure_weekly_menu_entries(db: Session, catering_id: int = 1) -> list[WeeklyMenuEntry]:
        """Ensure all 28 (Monday..Sunday x Breakfast..Dinner) weekly timetable cells exist for a catering."""
        WeeklyMenuEntry.__table__.create(bind=db.get_bind(), checkfirst=True)
        existing = {
            (row.day_of_week, row.meal_type): row
            for row in db.scalars(
                select(WeeklyMenuEntry).where(WeeklyMenuEntry.catering_id == catering_id)
            ).all()
        }
        created = False
        for day_idx, _day_name in WEEKDAY_NAMES:
            for meal_type in MEAL_ORDER:
                if (day_idx, meal_type) not in existing:
                    entry = WeeklyMenuEntry(
                        catering_id=catering_id,
                        day_of_week=day_idx,
                        meal_type=meal_type,
                        veg_dish="",
                        non_veg_dish="",
                        is_published=False,
                        published_at=None,
                    )
                    db.add(entry)
                    existing[(day_idx, meal_type)] = entry
                    created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
        return [
            existing[(day_idx, meal_type)]
            for day_idx, _ in WEEKDAY_NAMES
            for meal_type in MEAL_ORDER
        ]

