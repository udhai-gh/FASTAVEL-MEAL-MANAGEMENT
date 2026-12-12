from datetime import datetime
from enum import Enum

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class UserRole(str, Enum):
    SUPER_ADMIN = "SUPER_ADMIN"
    STUDENT = "STUDENT"
    FOOD_SERVER = "FOOD_SERVER"
    ADMIN = "ADMIN"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    catering_id: Mapped[int | None] = mapped_column(
        ForeignKey("caterings.id", ondelete="SET NULL"), index=True, nullable=True
    )
    account_status: Mapped[str] = mapped_column(String(20), default="ACTIVE", nullable=False)
    first_login_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    student: Mapped["Student | None"] = relationship("Student", back_populates="user", uselist=False)
    food_server: Mapped["FoodServer | None"] = relationship("FoodServer", back_populates="user", uselist=False)
    otp_verifications: Mapped[list["OTPVerification"]] = relationship(
        "OTPVerification", back_populates="user", cascade="all, delete-orphan"
    )
