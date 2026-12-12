from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_server
from app.models.meal import MEAL_LABELS, MealCollection
from app.models.server import FoodServer
from app.models.student import FoodCategory, Student
from app.repositories.meal_repo import MealRepository
from app.schemas.auth import ChangePasswordRequest
from app.schemas.common import APIResponse
from app.schemas.meal import ApproveQRRequest, VerifyQRRequest
from app.services.auth_service import AuthService
from app.services.meal_service import MealService
from app.utils.time_utils import (
    ensure_aware,
    format_time_12h,
    format_time_24h,
    now_kolkata,
    today_kolkata,
)

router = APIRouter(prefix="/server", tags=["Food Server"])


@router.get("/dashboard", response_model=APIResponse[dict])
def get_server_dashboard(
    server: FoodServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    today = today_kolkata()
    now_dt = now_kolkata()
    now_t = now_dt.timetz().replace(tzinfo=None)
    sessions = MealRepository.ensure_sessions_for_date(db, today, catering_id=server.catering_id)

    active_sessions = [s for s in sessions if s.is_enabled and s.start_time <= now_t <= s.end_time]
    current_session = active_sessions[0] if active_sessions else None
    upcoming = [s for s in sessions if s.is_enabled and s.start_time > now_t]
    next_session = upcoming[0] if upcoming else None

    eligible_total = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == server.catering_id,
                Student.is_active.is_(True),
            )
        )
        or 0
    )
    eligible_veg = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == server.catering_id,
                Student.is_active.is_(True),
                Student.food_category == FoodCategory.VEG.value,
            )
        )
        or 0
    )
    eligible_non_veg = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == server.catering_id,
                Student.is_active.is_(True),
                Student.food_category == FoodCategory.NON_VEG.value,
            )
        )
        or 0
    )

    if current_session:
        distributed_count = (
            db.scalar(
                select(func.count(MealCollection.id)).where(
                    MealCollection.meal_session_id == current_session.id
                )
            )
            or 0
        )
        veg_count = (
            db.scalar(
                select(func.count(MealCollection.id)).where(
                    MealCollection.meal_session_id == current_session.id,
                    MealCollection.food_category == FoodCategory.VEG.value,
                )
            )
            or 0
        )
        non_veg_count = (
            db.scalar(
                select(func.count(MealCollection.id)).where(
                    MealCollection.meal_session_id == current_session.id,
                    MealCollection.food_category == FoodCategory.NON_VEG.value,
                )
            )
            or 0
        )
        remaining_count = max(0, eligible_total - distributed_count)
    else:
        distributed_count = 0
        veg_count = 0
        non_veg_count = 0
        remaining_count = 0

    # Today's overview per meal
    session_ids = {s.id: s for s in sessions}
    all_today_collections = db.scalars(
        select(MealCollection)
        .where(MealCollection.meal_session_id.in_(list(session_ids.keys())))
        .order_by(MealCollection.collected_at.desc())
    ).all()

    breakdown = []
    for s in sessions:
        s_cols = [c for c in all_today_collections if c.meal_session_id == s.id]
        breakdown.append(
            {
                "meal_type": s.meal_type,
                "meal_label": MEAL_LABELS.get(s.meal_type, s.meal_type),
                "timing_display": f"{format_time_12h(s.start_time)} – {format_time_12h(s.end_time)}",
                "is_active_now": bool(current_session and current_session.id == s.id),
                "distributed": len(s_cols),
                "veg_count": sum(1 for c in s_cols if c.food_category == FoodCategory.VEG.value),
                "non_veg_count": sum(1 for c in s_cols if c.food_category == FoodCategory.NON_VEG.value),
            }
        )

    recent_collections = [
        {
            "collection_id": c.id,
            "student_id": c.student.student_id,
            "student_name": c.student.name,
            "department": c.student.department,
            "hostel_name": c.student.hostel_name,
            "food_category": c.food_category,
            "meal_type": c.meal_type,
            "meal_label": MEAL_LABELS.get(c.meal_type, c.meal_type),
            "collected_at": ensure_aware(c.collected_at).isoformat(),
            "server_name": c.server.name if c.server else server.name,
        }
        for c in all_today_collections[:20]
    ]

    student_statuses = []
    if current_session:
        tx_rows = MealRepository.ensure_all_student_transactions_for_session(db, current_session)
        student_statuses = [
            {
                "student_id": tx.student.student_id,
                "student_name": tx.student.name,
                "department": tx.student.department,
                "hostel_name": tx.student.hostel_name,
                "food_category": tx.student.food_category,
                "meal_type": tx.meal_type,
                "meal_label": MEAL_LABELS.get(tx.meal_type, tx.meal_type),
                "collection_status": tx.collection_status,
                "collected_at": ensure_aware(tx.collected_at).isoformat() if tx.collected_at else None,
            }
            for tx in tx_rows
        ]

    return APIResponse(
        data={
            "server_time_ist": now_dt.isoformat(),
            "date": str(today),
            "current_session": (
                {
                    "session_id": current_session.id,
                    "meal_type": current_session.meal_type,
                    "meal_label": MEAL_LABELS.get(current_session.meal_type, current_session.meal_type),
                    "start_time": format_time_24h(current_session.start_time),
                    "end_time": format_time_24h(current_session.end_time),
                    "timing_display": f"{format_time_12h(current_session.start_time)} – {format_time_12h(current_session.end_time)}",
                    "veg_menu": current_session.veg_menu,
                    "non_veg_menu": current_session.non_veg_menu,
                }
                if current_session
                else None
            ),
            "next_session": (
                {
                    "meal_type": next_session.meal_type,
                    "meal_label": MEAL_LABELS.get(next_session.meal_type, next_session.meal_type),
                    "timing_display": f"{format_time_12h(next_session.start_time)} – {format_time_12h(next_session.end_time)}",
                }
                if next_session
                else None
            ),
            "total_eligible_students": eligible_total,
            "eligible_veg_students": eligible_veg,
            "eligible_non_veg_students": eligible_non_veg,
            "total_meals_distributed": distributed_count,
            "remaining_meals": remaining_count,
            "veg_meal_count": veg_count,
            "non_veg_meal_count": non_veg_count,
            "today_breakdown": breakdown,
            "recent_collections": recent_collections,
            "student_statuses": student_statuses,
        },
        message="Server dashboard data retrieved.",
    )


@router.post("/scan/verify", response_model=APIResponse[dict])
def verify_qr_token(
    req: VerifyQRRequest,
    request: Request,
    server: FoodServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    data = MealService.verify_qr(db, req.token, server, server.user_id, ip)
    return APIResponse(data=data, message="QR Code verified. Review student category and approve.")


@router.post("/scan/approve", response_model=APIResponse[dict])
def approve_qr_token(
    req: ApproveQRRequest,
    request: Request,
    server: FoodServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    data = MealService.approve_qr(db, req.token_id, server, server.user_id, ip)
    return APIResponse(data=data, message=data["message"])


@router.get("/recent-collections", response_model=APIResponse[list])
def get_recent_collections(
    server: FoodServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    today = today_kolkata()
    sessions = MealRepository.ensure_sessions_for_date(db, today, catering_id=server.catering_id)
    session_ids = [s.id for s in sessions]
    rows = db.scalars(
        select(MealCollection)
        .where(MealCollection.meal_session_id.in_(session_ids))
        .order_by(MealCollection.collected_at.desc())
        .limit(30)
    ).all()

    items = [
        {
            "collection_id": r.id,
            "student_id": r.student.student_id,
            "student_name": r.student.name,
            "department": r.student.department,
            "hostel_name": r.student.hostel_name,
            "food_category": r.food_category,
            "meal_type": r.meal_type,
            "meal_label": MEAL_LABELS.get(r.meal_type, r.meal_type),
            "collected_at": ensure_aware(r.collected_at).isoformat(),
            "server_name": r.server.name if r.server else server.name,
        }
        for r in rows
    ]
    return APIResponse(data=items, message="Recent collections retrieved.")


@router.get("/profile", response_model=APIResponse[dict])
def get_server_profile(server: FoodServer = Depends(get_current_server)):
    return APIResponse(
        data={
            "server_code": server.server_code,
            "name": server.name,
            "email": server.email,
            "counter_name": server.counter_name,
            "is_active": server.is_active,
        },
        message="Server profile retrieved.",
    )


@router.post("/change-password", response_model=APIResponse[dict])
def change_server_password(
    req: ChangePasswordRequest,
    request: Request,
    server: FoodServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    data = AuthService.change_password(
        db=db,
        user=server.user,
        current_password=req.current_password,
        new_password=req.new_password,
        ip_address=ip,
        user_agent=ua,
    )
    return APIResponse(data=data, message="Password updated successfully.")
