from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.catering import Catering
from app.models.server import FoodServer
from app.models.student import Student
from app.models.user import User, UserRole
from app.repositories.user_repo import UserRepository

bearer_scheme = HTTPBearer(auto_error=False)


def _assert_catering_active(db: Session, user: User) -> None:
    if user.role == UserRole.SUPER_ADMIN.value:
        return
    if not user.catering_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "NO_CATERING_ASSIGNED", "message": "Account is not assigned to any catering."},
        )
    cat = db.scalar(select(Catering).where(Catering.id == user.catering_id))
    if not cat or not cat.is_active or cat.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "CATERING_SUSPENDED", "message": "Your catering account is currently suspended or inactive."},
        )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "NOT_AUTHENTICATED", "message": "Authentication token required."},
        )

    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Access token is invalid or expired."},
        )

    user = UserRepository.get_by_id(db, int(payload["sub"]))
    if not user or not user.is_active or user.account_status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "ACCOUNT_INACTIVE", "message": "User account is inactive or missing."},
        )
    _assert_catering_active(db, user)
    return user


def require_role(*roles: UserRole):
    allowed = {r.value for r in roles}

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "You do not have permission to access this resource."},
            )
        return user

    return dependency


def get_current_student(
    user: User = Depends(require_role(UserRole.STUDENT)),
    db: Session = Depends(get_db),
) -> Student:
    student = UserRepository.get_student_by_user_id(db, user.id)
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PROFILE_NOT_FOUND", "message": "Student profile not found."},
        )
    if not student.is_active or student.account_status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "STUDENT_INACTIVE", "message": "Student account is inactive."},
        )
    return student


def get_current_server(
    user: User = Depends(require_role(UserRole.FOOD_SERVER)),
    db: Session = Depends(get_db),
) -> FoodServer:
    server = UserRepository.get_server_by_user_id(db, user.id)
    if not server:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "SERVER_NOT_FOUND", "message": "Food server profile not found."},
        )
    if not server.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "SERVER_INACTIVE", "message": "Food server account is inactive."},
        )
    return server


def get_current_admin(user: User = Depends(require_role(UserRole.ADMIN))) -> User:
    return user


def get_current_admin_catering_id(user: User = Depends(get_current_admin)) -> int:
    if not user.catering_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "NO_CATERING_ASSIGNED", "message": "Admin account is not assigned to any catering."},
        )
    return user.catering_id


def get_current_super_admin(user: User = Depends(require_role(UserRole.SUPER_ADMIN))) -> User:
    return user
