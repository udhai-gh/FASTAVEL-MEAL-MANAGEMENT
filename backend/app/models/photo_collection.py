from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.utils.time_utils import now_kolkata


class PhotoCollectionLink(Base):
    __tablename__ = "photo_collection_links"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    class_name: Mapped[str] = mapped_column(String(120), nullable=False)
    example_roll_number: Mapped[str] = mapped_column(String(40), default="717825F255", nullable=False)
    example_email: Mapped[str] = mapped_column(String(160), default="717825f255@kce.ac.in", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    pending_photos: Mapped[list["PendingStudentPhoto"]] = relationship(
        "PendingStudentPhoto", back_populates="collection_link", cascade="all, delete-orphan"
    )


class PendingStudentPhoto(Base):
    __tablename__ = "pending_student_photos"
    __table_args__ = (
        Index("ix_pending_photos_link_roll", "collection_link_id", "roll_number"),
        Index("ix_pending_photos_status", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    catering_id: Mapped[int] = mapped_column(
        ForeignKey("caterings.id", ondelete="CASCADE"), default=1, index=True, nullable=False
    )
    collection_link_id: Mapped[int] = mapped_column(
        ForeignKey("photo_collection_links.id", ondelete="CASCADE"), nullable=False
    )
    roll_number: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    submitted_name: Mapped[str] = mapped_column(String(120), nullable=False)
    photo_data_url: Mapped[str] = mapped_column(Text, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(40), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="PENDING", nullable=False)
    imported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_kolkata, nullable=False)

    collection_link: Mapped["PhotoCollectionLink"] = relationship(
        "PhotoCollectionLink", back_populates="pending_photos"
    )
