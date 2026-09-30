from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class MealServing(Base):
    __tablename__ = "meal_servings"
    __table_args__ = (
        UniqueConstraint("student_id", "dinner_session_id", name="uq_student_dinner_session"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, autoincrement=True)
    student_id: Mapped[int] = mapped_column(Integer, ForeignKey("students.id", ondelete="CASCADE"), index=True, nullable=False)
    dinner_session_id: Mapped[int] = mapped_column(Integer, ForeignKey("dinner_sessions.id", ondelete="CASCADE"), index=True, nullable=False)
    token_id: Mapped[int] = mapped_column(Integer, ForeignKey("dinner_tokens.id", ondelete="CASCADE"), unique=True, nullable=False)
    server_id: Mapped[int] = mapped_column(Integer, ForeignKey("mess_servers.id", ondelete="RESTRICT"), index=True, nullable=False)
    served_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    # Relationships
    student = relationship("Student", back_populates="servings")
    session = relationship("DinnerSession", back_populates="servings")
    token = relationship("DinnerToken", back_populates="serving")
    server = relationship("MessServer", back_populates="servings")
