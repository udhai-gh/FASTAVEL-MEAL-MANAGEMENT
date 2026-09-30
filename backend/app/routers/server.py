from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_server
from app.models.server import MessServer
from app.models.user import User
from app.repositories.dinner_repo import DinnerSessionRepository, MealServingRepository
from app.schemas.common import APIResponse
from app.services.dinner_service import DinnerService

router = APIRouter(prefix="/server", tags=["Mess Server"])


class VerifyTokenRequest(BaseModel):
    raw_token: str


class ApproveTokenRequest(BaseModel):
    token_id: int


@router.post("/dinner/verify", response_model=APIResponse[dict])
def verify_token(
    req: VerifyTokenRequest,
    request: Request,
    server: MessServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    result = DinnerService.verify_token(db, req.raw_token, server, server.user_id, ip)
    return APIResponse(success=True, data=result, message="Token verified successfully. Review student details and approve.")


@router.post("/dinner/approve", response_model=APIResponse[dict])
def approve_dinner(
    req: ApproveTokenRequest,
    request: Request,
    server: MessServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    result = DinnerService.approve_dinner(db, req.token_id, server, server.user_id, ip)
    return APIResponse(success=True, data=result, message="Dinner approved successfully.")


@router.get("/recent-servings", response_model=APIResponse[list])
def get_recent_servings(
    server: MessServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    today_session = DinnerSessionRepository.get_today_session(db)
    if not today_session:
        return APIResponse(success=True, data=[], message="No active session today.")

    servings = MealServingRepository.list_recent(db, today_session.id)
    data = [
        {
            "serving_id": s.id,
            "student_name": s.student.name if s.student else "N/A",
            "student_id": s.student.student_id if s.student else "N/A",
            "hostel": s.student.hostel if s.student else "N/A",
            "served_at": s.served_at.isoformat(),
        }
        for s in servings
    ]
    total = MealServingRepository.count_servings_today(db, today_session.id)
    return APIResponse(
        success=True,
        data=data,
        message=f"{total} servings recorded today.",
    )


@router.get("/dashboard", response_model=APIResponse[dict])
def server_dashboard(
    server: MessServer = Depends(get_current_server),
    db: Session = Depends(get_db),
):
    today_session = DinnerSessionRepository.get_today_session(db)
    served = 0
    session_data = None
    if today_session:
        served = MealServingRepository.count_servings_today(db, today_session.id)
        session_data = {
            "id": today_session.id,
            "session_date": str(today_session.session_date),
            "meal_type": today_session.meal_type,
            "start_time": str(today_session.start_time),
            "end_time": str(today_session.end_time),
        }
    return APIResponse(
        success=True,
        data={
            "server_name": server.name,
            "session": session_data,
            "total_served_today": served,
        },
        message="Dashboard loaded",
    )
