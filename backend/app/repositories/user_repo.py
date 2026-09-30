from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.user import User
from app.utils.time_utils import now_kolkata


class UserRepository:
    @staticmethod
    def get_by_id(db: Session, user_id: int) -> User | None:
        return db.scalar(select(User).where(User.id == user_id))

    @staticmethod
    def get_by_username(db: Session, username: str) -> User | None:
        return db.scalar(select(User).where(User.username == username))

    @staticmethod
    def update_last_login(db: Session, user: User) -> None:
        user.last_login_at = now_kolkata()
        db.add(user)
        db.commit()
