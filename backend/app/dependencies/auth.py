from collections.abc import Callable
from fastapi import Depends, HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_token
from app.models.server import MessServer
from app.models.student import Student
from app.models.user import User, UserRole
from app.repositories.user_repo import UserRepository

bearer_scheme = HTTPBearer(auto_error=True)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Security(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    token = credentials.credentials
    payload = decode_token(token, settings.JWT_SECRET)
    if not payload or payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Invalid or expired access token."},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Malformed token payload."},
        )

    user = UserRepository.get_by_id(db, int(user_id))
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "USER_INACTIVE", "message": "User is inactive or deleted."},
        )

    return user


def require_role(required_role: str) -> Callable[[User], User]:
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role != required_role:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": f"Requires {required_role} role."},
            )
        return current_user

    return role_checker


def get_current_student(
    current_user: User = Depends(require_role(UserRole.STUDENT.value)),
) -> Student:
    if not current_user.student_profile or not current_user.student_profile.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "STUDENT_INACTIVE", "message": "Student profile is not active."},
        )
    return current_user.student_profile


def get_current_server(
    current_user: User = Depends(require_role(UserRole.MESS_SERVER.value)),
) -> MessServer:
    if not current_user.server_profile or not current_user.server_profile.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "SERVER_INACTIVE", "message": "Mess server account is not active."},
        )
    return current_user.server_profile


def get_current_admin(
    current_user: User = Depends(require_role(UserRole.ADMIN.value)),
) -> User:
    return current_user
