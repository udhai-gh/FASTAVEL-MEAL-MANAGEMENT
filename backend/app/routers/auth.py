from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_user
from app.models.user import User, UserRole
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    OTPResendRequest,
    OTPVerifyRequest,
    RefreshRequest,
    StudentRegisterRequest,
)
from app.schemas.common import APIResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _client_info(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    return ip, ua


@router.post("/student/register", response_model=APIResponse[dict], status_code=status.HTTP_201_CREATED)
def student_register(req: StudentRegisterRequest, request: Request, db: Session = Depends(get_db)):
    ip, _ = _client_info(request)
    data = AuthService.register_student(
        db=db,
        student_id=req.student_id,
        name=req.name,
        email=req.email,
        department=req.department,
        hostel_name=req.hostel_name,
        password=req.password,
        ip_address=ip,
    )
    return APIResponse(data=data, message="Student account registered successfully.")


@router.post("/student/login", response_model=APIResponse[dict])
def student_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, ua = _client_info(request)
    data = AuthService.authenticate(db, req.username, req.password, UserRole.STUDENT.value, ip, ua)
    msg = data.get("message") or "Student login successful."
    return APIResponse(data=data, message=msg)


@router.post("/student/verify-otp", response_model=APIResponse[dict])
def student_verify_otp(req: OTPVerifyRequest, request: Request, db: Session = Depends(get_db)):
    ip, ua = _client_info(request)
    data = AuthService.verify_student_otp(db, req.challenge_token, req.otp, ip, ua)
    return APIResponse(data=data, message="OTP verified. Login successful.")


@router.post("/student/resend-otp", response_model=APIResponse[dict])
def student_resend_otp(req: OTPResendRequest, request: Request, db: Session = Depends(get_db)):
    ip, ua = _client_info(request)
    data = AuthService.resend_student_otp(db, req.challenge_token, ip, ua)
    return APIResponse(data=data, message="OTP sent successfully.")


@router.post("/server/login", response_model=APIResponse[dict])
def server_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, ua = _client_info(request)
    data = AuthService.authenticate(db, req.username, req.password, UserRole.FOOD_SERVER.value, ip, ua)
    return APIResponse(data=data, message="Food server login successful.")


@router.post("/admin/login", response_model=APIResponse[dict])
def admin_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip, ua = _client_info(request)
    data = AuthService.authenticate(db, req.username, req.password, UserRole.ADMIN.value, ip, ua)
    return APIResponse(data=data, message="Admin login successful.")


@router.post("/refresh", response_model=APIResponse[dict])
def refresh_token(req: RefreshRequest, db: Session = Depends(get_db)):
    data = AuthService.refresh(db, req.refresh_token)
    return APIResponse(data=data, message="Token refreshed.")


@router.post("/logout", response_model=APIResponse[dict])
def logout(req: LogoutRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    AuthService.logout(db, req.refresh_token, user.id)
    return APIResponse(data={"logged_out": True}, message="Logged out successfully.")


@router.get("/me", response_model=APIResponse[dict])
def get_me(user: User = Depends(get_current_user)):
    profile: dict = {
        "user_id": user.id,
        "username": user.username,
        "role": user.role,
        "is_active": user.is_active,
        "name": user.username,
    }
    if user.role == UserRole.STUDENT.value and user.student:
        st = user.student
        profile.update({
            "student_id": st.student_id,
            "email": st.email,
            "name": st.name,
            "department": st.department,
            "hostel_name": st.hostel_name,
            "food_category": st.food_category,
            "first_login_completed": st.first_login_completed,
            "account_status": st.account_status,
        })
    elif user.role == UserRole.FOOD_SERVER.value and user.food_server:
        srv = user.food_server
        profile.update({
            "server_code": srv.server_code,
            "name": srv.name,
            "counter_name": srv.counter_name,
        })
    return APIResponse(data=profile, message="Profile retrieved.")
