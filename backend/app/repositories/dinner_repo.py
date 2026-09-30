import secrets
import hashlib
from datetime import date, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.session import DinnerSession
from app.models.student import Student
from app.models.token import DinnerToken, TokenStatus
from app.models.serving import MealServing
from app.repositories.audit_repo import AuditRepository
from app.utils.time_utils import now_kolkata, today_kolkata, time_kolkata


class DinnerSessionRepository:
    @staticmethod
    def get_today_session(db: Session, meal_type: str = "DINNER") -> DinnerSession | None:
        today = today_kolkata()
        return db.scalar(
            select(DinnerSession).where(
                DinnerSession.session_date == today,
                DinnerSession.meal_type == meal_type,
                DinnerSession.is_active == True,  # noqa: E712
            )
        )

    @staticmethod
    def create(
        db: Session,
        session_date: date,
        meal_type: str,
        start_time: time,
        end_time: time,
    ) -> DinnerSession:
        existing = db.scalar(
            select(DinnerSession).where(
                DinnerSession.session_date == session_date,
                DinnerSession.meal_type == meal_type,
            )
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "SESSION_EXISTS",
                    "message": f"A {meal_type} session for {session_date} already exists.",
                },
            )
        session = DinnerSession(
            session_date=session_date,
            meal_type=meal_type,
            start_time=start_time,
            end_time=end_time,
            is_active=True,
        )
        db.add(session)
        db.commit()
        db.refresh(session)
        return session

    @staticmethod
    def list_all(db: Session) -> list[DinnerSession]:
        return list(db.scalars(select(DinnerSession).order_by(DinnerSession.session_date.desc())))


class DinnerTokenRepository:
    @staticmethod
    def generate_opaque_token() -> tuple[str, str]:
        """Returns (raw_token_string, sha256_hash_for_storage)."""
        raw = "DNR_" + secrets.token_hex(32)
        token_hash = hashlib.sha256(raw.encode()).hexdigest()
        return raw, token_hash

    @staticmethod
    def get_active_token_for_student(db: Session, student_id: int, session_id: int) -> DinnerToken | None:
        return db.scalar(
            select(DinnerToken).where(
                DinnerToken.student_id == student_id,
                DinnerToken.dinner_session_id == session_id,
                DinnerToken.status == TokenStatus.ACTIVE.value,
            )
        )

    @staticmethod
    def get_by_hash(db: Session, token_hash: str) -> DinnerToken | None:
        return db.scalar(
            select(DinnerToken).where(DinnerToken.token_hash == token_hash)
        )

    @staticmethod
    def create_token(db: Session, student_id: int, session_id: int) -> tuple[DinnerToken, str]:
        """Creates a new ACTIVE token. Returns (token_model, raw_token_value)."""
        # Expire any previous un-used tokens for this student+session
        existing = db.scalars(
            select(DinnerToken).where(
                DinnerToken.student_id == student_id,
                DinnerToken.dinner_session_id == session_id,
                DinnerToken.status == TokenStatus.ACTIVE.value,
            )
        ).all()
        for t in existing:
            t.status = TokenStatus.EXPIRED.value

        raw, token_hash = DinnerTokenRepository.generate_opaque_token()
        expires_at = now_kolkata() + timedelta(minutes=settings.QR_EXPIRY_MINUTES)

        token = DinnerToken(
            student_id=student_id,
            dinner_session_id=session_id,
            token_hash=token_hash,
            status=TokenStatus.ACTIVE.value,
            expires_at=expires_at,
        )
        db.add(token)
        db.commit()
        db.refresh(token)
        return token, raw


class MealServingRepository:
    @staticmethod
    def get_serving_for_student(db: Session, student_id: int, session_id: int) -> MealServing | None:
        return db.scalar(
            select(MealServing).where(
                MealServing.student_id == student_id,
                MealServing.dinner_session_id == session_id,
            )
        )

    @staticmethod
    def count_servings_today(db: Session, session_id: int) -> int:
        from sqlalchemy import func
        return db.scalar(
            select(func.count()).where(MealServing.dinner_session_id == session_id)
        ) or 0

    @staticmethod
    def list_recent(db: Session, session_id: int, limit: int = 20) -> list[MealServing]:
        return list(
            db.scalars(
                select(MealServing)
                .where(MealServing.dinner_session_id == session_id)
                .order_by(MealServing.served_at.desc())
                .limit(limit)
            )
        )
