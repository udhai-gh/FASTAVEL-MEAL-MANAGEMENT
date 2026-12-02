from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    verify_password,
)
from app.models.user import UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.utils.time_utils import now_kolkata


class AuthService:
    @staticmethod
    def authenticate(
        db: Session,
        username: str,
        password: str,
        expected_role: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        clean_username = username.strip()
        user = UserRepository.get_by_username(db, clean_username)

        if not user or not verify_password(password, user.password_hash):
            AuditRepository.log(
                db=db,
                action="LOGIN_FAILED",
                user_id=user.id if user else None,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"username": clean_username, "expected_role": expected_role},
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CREDENTIALS", "message": "Invalid credentials."},
            )

        if user.role != expected_role:
            AuditRepository.log(
                db=db,
                action="LOGIN_ROLE_MISMATCH",
                user_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"actual_role": user.role, "expected_role": expected_role},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "ROLE_MISMATCH", "message": "Please sign in through your assigned role portal."},
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "ACCOUNT_INACTIVE", "message": "Account is deactivated. Contact administrator."},
            )

        display_name = user.username
        if user.role == UserRole.STUDENT.value:
            student = UserRepository.get_student_by_user_id(db, user.id)
            if not student or not student.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "STUDENT_INACTIVE", "message": "Student profile is deactivated. Contact administrator."},
                )
            display_name = student.name
        elif user.role == UserRole.FOOD_SERVER.value:
            server = UserRepository.get_server_by_user_id(db, user.id)
            if not server or not server.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "SERVER_INACTIVE", "message": "Food server profile is deactivated."},
                )
            display_name = server.name

        user.last_login_at = now_kolkata()
        db.commit()

        AuditRepository.log(
            db=db,
            action="LOGIN_SUCCESS",
            user_id=user.id,
            entity_type="User",
            entity_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return {
            "access_token": create_access_token(user.id, user.role, user.username),
            "refresh_token": create_refresh_token(user.id, user.role, user.username),
            "token_type": "bearer",
            "role": user.role,
            "username": user.username,
            "name": display_name,
            "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        }

    @staticmethod
    def refresh(db: Session, refresh_token: str) -> dict:
        payload = decode_refresh_token(refresh_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_REFRESH_TOKEN", "message": "Refresh token is invalid or expired."},
            )

        jti = payload.get("jti")
        if jti and AuditRepository.is_refresh_revoked(db, jti):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "TOKEN_REVOKED", "message": "Session has been signed out."},
            )

        user_id = int(payload["sub"])
        user = UserRepository.get_by_id(db, user_id)
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "ACCOUNT_INACTIVE", "message": "User account is inactive."},
            )

        # Rotate refresh token and revoke old jti
        if jti:
            AuditRepository.revoke_refresh(db, jti, user.id)

        display_name = user.username
        if user.role == UserRole.STUDENT.value and user.student:
            display_name = user.student.name
        elif user.role == UserRole.FOOD_SERVER.value and user.food_server:
            display_name = user.food_server.name

        return {
            "access_token": create_access_token(user.id, user.role, user.username),
            "refresh_token": create_refresh_token(user.id, user.role, user.username),
            "token_type": "bearer",
            "role": user.role,
            "username": user.username,
            "name": display_name,
            "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        }

    @staticmethod
    def logout(db: Session, refresh_token: str | None, user_id: int | None) -> None:
        if refresh_token:
            payload = decode_refresh_token(refresh_token)
            if payload and payload.get("jti"):
                AuditRepository.revoke_refresh(db, payload["jti"], int(payload["sub"]))
        if user_id:
            AuditRepository.log(db=db, action="LOGOUT", user_id=user_id)
