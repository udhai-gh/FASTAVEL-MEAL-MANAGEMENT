from datetime import date, datetime, time

from sqlalchemy import Boolean, Date, DateTime, Integer, String, Time, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class DinnerSession(Base):
    __tablename__ = "dinner_sessions"
    __table_args__ = (
        UniqueConstraint("session_date", "meal_type", name="uq_session_date_meal_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, autoincrement=True)
    session_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), default="DINNER", nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    # Relationships
    tokens = relationship("DinnerToken", back_populates="session", cascade="all, delete-orphan")
    servings = relationship("MealServing", back_populates="session", cascade="all, delete-orphan")
