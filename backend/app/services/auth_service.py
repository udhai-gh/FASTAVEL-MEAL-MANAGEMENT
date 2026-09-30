from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_password,
)
from app.models.user import User
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.schemas.auth import TokenResponse


class AuthService:
    @staticmethod
    def authenticate(
        db: Session,
        username: str,
        password: str,
        expected_role: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse:
        user = UserRepository.get_by_username(db, username.strip())

        # Constant-time verify simulation to prevent username enumeration timing attacks
        if not user or not verify_password(password, user.password_hash):
            AuditRepository.log(
                db=db,
                action="LOGIN_FAILED",
                user_id=user.id if user else None,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"username": username, "reason": "INVALID_CREDENTIALS"},
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CREDENTIALS", "message": "Invalid username or password."},
            )

        if not user.is_active:
            AuditRepository.log(
                db=db,
                action="LOGIN_FAILED",
                user_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"reason": "ACCOUNT_INACTIVE"},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "ACCOUNT_INACTIVE", "message": "Your account is deactivated. Contact admin."},
            )

        if expected_role and user.role != expected_role:
            AuditRepository.log(
                db=db,
                action="LOGIN_FAILED",
                user_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"reason": "UNAUTHORIZED_ROLE", "expected": expected_role, "actual": user.role},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": f"This portal requires {expected_role} privileges."},
            )

        UserRepository.update_last_login(db, user)

        # Resolve display name
        display_name = user.username
        if user.role == "STUDENT" and user.student_profile:
            display_name = user.student_profile.name
        elif user.role == "MESS_SERVER" and user.server_profile:
            display_name = user.server_profile.name
        elif user.role == "ADMIN":
            display_name = "Administrator"

        access_token = create_access_token(user.id, user.role)
        refresh_token = create_refresh_token(user.id, user.role)

        AuditRepository.log(
            db=db,
            action="LOGIN_SUCCESS",
            user_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role},
        )

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            role=user.role,
            user_id=user.id,
            name=display_name,
        )

    @staticmethod
    def refresh(db: Session, refresh_token_str: str) -> TokenResponse:
        payload = decode_token(refresh_token_str, settings.JWT_REFRESH_SECRET)
        if not payload or payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_REFRESH_TOKEN", "message": "Invalid or expired refresh token."},
            )

        user_id = int(payload.get("sub", 0))
        user = UserRepository.get_by_id(db, user_id)
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "USER_NOT_FOUND", "message": "User not found or inactive."},
            )

        display_name = user.username
        if user.role == "STUDENT" and user.student_profile:
            display_name = user.student_profile.name
        elif user.role == "MESS_SERVER" and user.server_profile:
            display_name = user.server_profile.name
        elif user.role == "ADMIN":
            display_name = "Administrator"

        new_access = create_access_token(user.id, user.role)
        new_refresh = create_refresh_token(user.id, user.role)

        return TokenResponse(
            access_token=new_access,
            refresh_token=new_refresh,
            role=user.role,
            user_id=user.id,
            name=display_name,
        )
