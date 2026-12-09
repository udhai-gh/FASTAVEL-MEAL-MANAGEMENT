from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_student
from app.models.meal import MEAL_LABELS, MealCollection
from app.models.student import Student
from app.schemas.common import APIResponse
from app.services.meal_service import MealService
from app.utils.time_utils import ensure_aware

router = APIRouter(prefix="/student", tags=["Student"])


@router.get("/profile", response_model=APIResponse[dict])
def get_student_profile(student: Student = Depends(get_current_student)):
    return APIResponse(
        data={
            "id": student.id,
            "student_id": student.student_id,
            "email": student.email,
            "name": student.name,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "food_category": student.food_category,
            "first_login_completed": student.first_login_completed,
            "account_status": student.account_status,
            "is_active": student.is_active,
        },
        message="Student profile retrieved.",
    )


@router.get("/meals/today", response_model=APIResponse[dict])
def get_today_meals(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_meals_dashboard(db, student)
    return APIResponse(data=data, message="Today's meal status retrieved.")


@router.get("/weekly-menu", response_model=APIResponse[dict])
def get_student_weekly_menu(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_weekly_menu(db, student)
    return APIResponse(data=data, message="Weekly meal menu retrieved.")


@router.post("/meals/{meal_type}/qr", response_model=APIResponse[dict])
def generate_meal_qr(
    meal_type: str,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    data = MealService.generate_meal_qr(db, student, meal_type, student.user_id, ip)
    return APIResponse(data=data, message=f"{data['meal_label']} QR Code generated.")


@router.get("/meals/history", response_model=APIResponse[list])
def get_meal_history(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(MealCollection)
        .where(MealCollection.student_id == student.id)
        .order_by(MealCollection.collected_at.desc())
        .limit(60)
    ).all()

    history = [
        {
            "collection_id": row.id,
            "meal_type": row.meal_type,
            "meal_label": MEAL_LABELS.get(row.meal_type, row.meal_type.title()),
            "food_category": row.food_category,
            "session_date": str(row.session.session_date) if row.session else None,
            "collected_at": ensure_aware(row.collected_at).isoformat(),
            "server_name": row.server.name if row.server else "Mess Counter",
        }
        for row in rows
    ]
    return APIResponse(data=history, message="Meal collection history retrieved.")


@router.get("/meal-menus", response_model=APIResponse[dict])
def get_student_saved_menus(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_saved_menus(db, student)
    return APIResponse(data=data, message="Saved meal menus retrieved.")


@router.get("/tokens", response_model=APIResponse[list])
def get_student_tokens(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_tokens(db, student)
    return APIResponse(data=data, message="Student meal tokens retrieved.")
