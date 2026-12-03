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
