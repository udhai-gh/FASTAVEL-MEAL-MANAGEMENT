from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class FoodServer(Base):
    __tablename__ = "food_servers"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    server_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    counter_name: Mapped[str] = mapped_column(String(80), default="Main Counter", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="food_server")
    collections: Mapped[list["MealCollection"]] = relationship("MealCollection", back_populates="server")
