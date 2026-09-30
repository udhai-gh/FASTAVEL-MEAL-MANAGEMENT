from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_student
from app.models.student import Student
from app.models.user import User
from app.repositories.dinner_repo import DinnerSessionRepository, MealServingRepository
from app.schemas.common import APIResponse
from app.services.dinner_service import DinnerService

router = APIRouter(prefix="/student", tags=["Student"])


@router.get("/profile", response_model=APIResponse[dict])
def get_student_profile(student: Student = Depends(get_current_student)):
    return APIResponse(
        success=True,
        data={
            "student_id": student.student_id,
            "name": student.name,
            "email": student.email,
            "hostel": student.hostel,
            "block": student.block,
            "room_number": student.room_number,
            "profile_photo": student.profile_photo,
            "is_active": student.is_active,
        },
        message="Profile retrieved",
    )


@router.get("/dinner/today", response_model=APIResponse[dict])
def get_today_dinner(student: Student = Depends(get_current_student), db: Session = Depends(get_db)):
    result = DinnerService.get_today_status(db, student)
    session_data = None
    if result["session"]:
        s = result["session"]
        session_data = {
            "id": s.id,
            "session_date": str(s.session_date),
            "meal_type": s.meal_type,
            "start_time": str(s.start_time),
            "end_time": str(s.end_time),
        }
    token_data = None
    if result["token"]:
        t = result["token"]
        token_data = {
            "token_id": t.id,
            "status": t.status,
            "expires_at": t.expires_at.isoformat(),
            "generated_at": t.generated_at.isoformat(),
        }
    serving_data = None
    if result["serving"]:
        srv = result["serving"]
        serving_data = {
            "serving_id": srv.id,
            "served_at": srv.served_at.isoformat(),
        }
    return APIResponse(
        success=True,
        data={
            "eligible": result["eligible"],
            "reason": result["reason"],
            "message": result["message"],
            "session": session_data,
            "active_token": token_data,
            "serving": serving_data,
        },
        message=result["message"],
    )


@router.post("/dinner/token", response_model=APIResponse[dict])
def generate_dinner_token(
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    result = DinnerService.generate_token(db, student, student.user_id, ip)
    return APIResponse(
        success=True,
        data=result,
        message="Dinner QR token generated. Show this QR to the mess server.",
    )


@router.get("/dinner/history", response_model=APIResponse[list])
def get_dinner_history(student: Student = Depends(get_current_student), db: Session = Depends(get_db)):
    servings = student.servings
    history = []
    for srv in sorted(servings, key=lambda x: x.served_at, reverse=True):
        history.append({
            "serving_id": srv.id,
            "served_at": srv.served_at.isoformat(),
            "dinner_date": str(srv.session.session_date) if srv.session else None,
            "meal_type": srv.session.meal_type if srv.session else None,
        })
    return APIResponse(success=True, data=history, message="Dinner history retrieved")
