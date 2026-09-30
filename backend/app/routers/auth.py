from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.dependencies.auth import get_current_user
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.schemas.auth import LoginRequest, RefreshTokenRequest, TokenResponse, UserProfileResponse
from app.schemas.common import APIResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def get_client_info(request: Request) -> tuple[str, str]:
    ip = request.client.host if request.client else "unknown"
    agent = request.headers.get("user-agent", "unknown")
    return ip, agent


@router.post("/student/login", response_model=APIResponse[TokenResponse])
def student_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, agent = get_client_info(request)
    tokens = AuthService.authenticate(
        db=db,
        username=req.username,
        password=req.password,
        expected_role=UserRole.STUDENT.value,
        ip_address=ip,
        user_agent=agent,
    )
    return APIResponse(
        success=True,
        data=tokens,
        message="Student logged in successfully",
    )


@router.post("/server/login", response_model=APIResponse[TokenResponse])
def server_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, agent = get_client_info(request)
    tokens = AuthService.authenticate(
        db=db,
        username=req.username,
        password=req.password,
        expected_role=UserRole.MESS_SERVER.value,
        ip_address=ip,
        user_agent=agent,
    )
    return APIResponse(
        success=True,
        data=tokens,
        message="Mess server logged in successfully",
    )


@router.post("/admin/login", response_model=APIResponse[TokenResponse])
def admin_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, agent = get_client_info(request)
    tokens = AuthService.authenticate(
        db=db,
        username=req.username,
        password=req.password,
        expected_role=UserRole.ADMIN.value,
        ip_address=ip,
        user_agent=agent,
    )
    return APIResponse(
        success=True,
        data=tokens,
        message="Administrator logged in successfully",
    )


@router.post("/refresh", response_model=APIResponse[TokenResponse])
def refresh_token(req: RefreshTokenRequest, db: Session = Depends(get_db)):
    tokens = AuthService.refresh(db=db, refresh_token_str=req.refresh_token)
    return APIResponse(
        success=True,
        data=tokens,
        message="Token refreshed successfully",
    )


@router.post("/logout", response_model=APIResponse[dict])
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ip, agent = get_client_info(request)
    AuditRepository.log(
        db=db,
        action="LOGOUT",
        user_id=current_user.id,
        ip_address=ip,
        user_agent=agent,
    )
    return APIResponse(
        success=True,
        data={"logged_out": True},
        message="Logged out successfully",
    )


@router.get("/me", response_model=APIResponse[UserProfileResponse])
def get_me(current_user: User = Depends(get_current_user)):
    display_name = current_user.username
    profile_details = None

    if current_user.role == UserRole.STUDENT.value and current_user.student_profile:
        display_name = current_user.student_profile.name
        profile_details = {
            "student_id": current_user.student_profile.student_id,
            "hostel": current_user.student_profile.hostel,
            "block": current_user.student_profile.block,
            "room_number": current_user.student_profile.room_number,
            "email": current_user.student_profile.email,
        }
    elif current_user.role == UserRole.MESS_SERVER.value and current_user.server_profile:
        display_name = current_user.server_profile.name
        profile_details = {
            "employee_id": current_user.server_profile.employee_id,
        }
    elif current_user.role == UserRole.ADMIN.value:
        display_name = "Administrator"

    profile = UserProfileResponse(
        id=current_user.id,
        username=current_user.username,
        role=current_user.role,
        is_active=current_user.is_active,
        name=display_name,
        profile_details=profile_details,
    )
    return APIResponse(
        success=True,
        data=profile,
        message="Profile retrieved",
    )
