from datetime import date, datetime, time
from enum import Enum

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class MealType(str, Enum):
    BREAKFAST = "BREAKFAST"
    LUNCH = "LUNCH"
    SNACKS = "SNACKS"
    DINNER = "DINNER"


MEAL_ORDER = [
    MealType.BREAKFAST.value,
    MealType.LUNCH.value,
    MealType.SNACKS.value,
    MealType.DINNER.value,
]

MEAL_LABELS = {
    MealType.BREAKFAST.value: "Breakfast",
    MealType.LUNCH.value: "Lunch",
    MealType.SNACKS.value: "Snacks",
    MealType.DINNER.value: "Dinner",
}


class TokenStatus(str, Enum):
    ACTIVE = "ACTIVE"
    USED = "USED"
    EXPIRED = "EXPIRED"
    REVOKED = "REVOKED"


class MealTransactionStatus(str, Enum):
    NOT_RECEIVED = "Not Received"
    RECEIVED = "Received"


class MealSessionConfig(Base):
    """Master schedule and default daily menu configuration for the 4 meal slots."""
    __tablename__ = "meal_session_configs"
    __table_args__ = (UniqueConstraint("catering_id", "meal_type", name="uq_catering_meal_config"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    display_name: Mapped[str] = mapped_column(String(40), nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    veg_menu: Mapped[str] = mapped_column(Text, default="", nullable=False)
    non_veg_menu: Mapped[str] = mapped_column(Text, default="", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )


class MealSession(Base):
    """Concrete daily meal session instance for a specific calendar date and meal type."""
    __tablename__ = "meal_sessions"
    __table_args__ = (
        UniqueConstraint("catering_id", "session_date", "meal_type", name="uq_catering_session_date_meal"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    session_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    veg_menu: Mapped[str] = mapped_column(Text, default="", nullable=False)
    non_veg_menu: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    tokens: Mapped[list["MealToken"]] = relationship("MealToken", back_populates="session")
    collections: Mapped[list["MealCollection"]] = relationship("MealCollection", back_populates="session")


class MealToken(Base):
    """Opaque cryptographic QR token bound to one student and one daily meal session."""
    __tablename__ = "meal_tokens"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True, nullable=False)
    meal_session_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    raw_token: Mapped[str | None] = mapped_column(String(128), nullable=True)
    special_dish_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=TokenStatus.ACTIVE.value, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    used_by_server_id: Mapped[int | None] = mapped_column(
        ForeignKey("food_servers.id", ondelete="SET NULL"), nullable=True
    )

    student: Mapped["Student"] = relationship("Student", back_populates="tokens")
    session: Mapped["MealSession"] = relationship("MealSession", back_populates="tokens")


class MealCollection(Base):
    """Immutable record of meal distribution; DB constraint guarantees one meal per slot per day."""
    __tablename__ = "meal_collections"
    __table_args__ = (
        UniqueConstraint("student_id", "meal_session_id", name="uq_student_meal_session"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True, nullable=False)
    meal_session_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    meal_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    food_category: Mapped[str] = mapped_column(String(16), nullable=False)
    token_id: Mapped[int] = mapped_column(
        ForeignKey("meal_tokens.id", ondelete="RESTRICT"), unique=True, nullable=False
    )
    server_id: Mapped[int | None] = mapped_column(
        ForeignKey("food_servers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    collected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    student: Mapped["Student"] = relationship("Student", back_populates="collections")
    session: Mapped["MealSession"] = relationship("MealSession", back_populates="collections")
    server: Mapped["FoodServer | None"] = relationship("FoodServer", back_populates="collections")


class MealTransaction(Base):
    """Student-specific meal transaction tracking Not Received -> Received per student, meal, and date."""
    __tablename__ = "meal_transactions"
    __table_args__ = (
        UniqueConstraint("student_id", "meal_id", "meal_date", name="uq_meal_tx_student_meal_date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True, nullable=False)
    meal_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    meal_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    meal_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    collection_status: Mapped[str] = mapped_column(
        String(24), default=MealTransactionStatus.NOT_RECEIVED.value, index=True, nullable=False
    )
    collected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    server_id: Mapped[int | None] = mapped_column(
        ForeignKey("food_servers.id", ondelete="SET NULL"), nullable=True
    )

    student: Mapped["Student"] = relationship("Student")
    session: Mapped["MealSession"] = relationship("MealSession")
    server: Mapped["FoodServer | None"] = relationship("FoodServer")


WEEKDAY_NAMES: list[tuple[int, str]] = [
    (0, "Monday"),
    (1, "Tuesday"),
    (2, "Wednesday"),
    (3, "Thursday"),
    (4, "Friday"),
    (5, "Saturday"),
    (6, "Sunday"),
]


class WeeklyMenuEntry(Base):
    """Weekly meal timetable cell storing separate Veg & Non-Veg dishes per weekday and meal."""
    __tablename__ = "weekly_menu_entries"
    __table_args__ = (
        UniqueConstraint("catering_id", "day_of_week", "meal_type", name="uq_catering_weekly_day_meal"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    day_of_week: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    regular_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    veg_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    non_veg_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    veg_special_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    non_veg_special_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    special_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    special_dish_available: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )


class DateMealMenu(Base):
    """Date-specific meal menu entry prepared in advance by Admin."""
    __tablename__ = "date_meal_menus"
    __table_args__ = (
        UniqueConstraint("catering_id", "meal_date", "meal_type", name="uq_catering_date_meal_menu"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    meal_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    veg_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    non_veg_dish: Mapped[str] = mapped_column(Text, default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_kolkata, onupdate=now_kolkata, nullable=False
    )

