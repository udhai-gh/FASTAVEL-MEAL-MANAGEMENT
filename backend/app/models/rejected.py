from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class RejectedAttempt(Base):
    __tablename__ = "rejected_attempts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, autoincrement=True)
    token_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("dinner_tokens.id", ondelete="SET NULL"), nullable=True, index=True)
    student_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("students.id", ondelete="SET NULL"), nullable=True, index=True)
    server_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("mess_servers.id", ondelete="SET NULL"), nullable=True, index=True)
    reason: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False, index=True)

    # Relationships
    token = relationship("DinnerToken")
    student = relationship("Student")
    server = relationship("MessServer")
