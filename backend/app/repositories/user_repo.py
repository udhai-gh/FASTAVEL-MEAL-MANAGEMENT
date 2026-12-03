from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.server import FoodServer
from app.models.student import Student
from app.models.user import User


class UserRepository:
    @staticmethod
    def get_by_id(db: Session, user_id: int) -> User | None:
        return db.scalar(select(User).where(User.id == user_id))

    @staticmethod
    def get_by_username(db: Session, username: str) -> User | None:
        return db.scalar(select(User).where(User.username == username))

    @staticmethod
    def get_by_username_ci(db: Session, username: str) -> User | None:
        return db.scalar(select(User).where(func.lower(User.username) == username.strip().lower()))

    @staticmethod
    def get_by_email_ci(db: Session, email: str) -> User | None:
        return db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))

    @staticmethod
    def get_student_by_user_id(db: Session, user_id: int) -> Student | None:
        return db.scalar(select(Student).where(Student.user_id == user_id))

    @staticmethod
    def get_student_by_student_id(db: Session, student_id: str) -> Student | None:
        return db.scalar(
            select(Student).where(func.upper(Student.student_id) == student_id.strip().upper())
        )

    @staticmethod
    def get_student_by_email(db: Session, email: str) -> Student | None:
        return db.scalar(
            select(Student).where(func.lower(Student.email) == email.strip().lower())
        )

    @staticmethod
    def get_server_by_user_id(db: Session, user_id: int) -> FoodServer | None:
        return db.scalar(select(FoodServer).where(FoodServer.user_id == user_id))

    @staticmethod
    def format_student_email(student_id: str, provided_email: str | None = None) -> str:
        """Default to studentID@kce.ac.in and preserve exact studentID casing when matching that format."""
        sid = student_id.strip().upper()
        default_email = f"{sid}@kce.ac.in"
        if not provided_email or not provided_email.strip():
            return default_email
        cleaned = provided_email.strip()
        if cleaned.lower() == default_email.lower():
            return default_email
        return cleaned.lower()
