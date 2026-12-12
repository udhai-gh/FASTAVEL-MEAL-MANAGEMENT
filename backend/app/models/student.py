from datetime import datetime
from enum import Enum

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class FoodCategory(str, Enum):
    VEG = "VEG"
    NON_VEG = "NON_VEG"


class AccountStatus(str, Enum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    student_id: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    department: Mapped[str] = mapped_column(String(100), nullable=False)
    year: Mapped[str | None] = mapped_column(String(40), nullable=True)
    hostel_name: Mapped[str] = mapped_column(String(100), nullable=False)
    food_category: Mapped[str] = mapped_column(String(16), default=FoodCategory.VEG.value, nullable=False)
    profile_photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    first_login_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    account_status: Mapped[str] = mapped_column(String(20), default=AccountStatus.ACTIVE.value, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="student")
    tokens: Mapped[list["MealToken"]] = relationship("MealToken", back_populates="student")
    collections: Mapped[list["MealCollection"]] = relationship("MealCollection", back_populates="student")
    otp_verifications: Mapped[list["OTPVerification"]] = relationship(
        "OTPVerification", back_populates="student", cascade="all, delete-orphan"
    )
