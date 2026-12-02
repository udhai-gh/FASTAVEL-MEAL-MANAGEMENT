from sqlalchemy import select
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
    def get_student_by_user_id(db: Session, user_id: int) -> Student | None:
        return db.scalar(select(Student).where(Student.user_id == user_id))

    @staticmethod
    def get_server_by_user_id(db: Session, user_id: int) -> FoodServer | None:
        return db.scalar(select(FoodServer).where(FoodServer.user_id == user_id))
