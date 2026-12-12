import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit import AuditLog, RejectedScanAttempt, RevokedRefreshToken
from app.models.server import FoodServer
from app.models.student import Student
from app.models.user import User


class AuditRepository:
    @staticmethod
    def log(
        db: Session,
        action: str,
        user_id: int | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
        metadata: dict | None = None,
        catering_id: int | None = None,
    ) -> None:
        if catering_id is None and user_id is not None:
            catering_id = db.scalar(select(User.catering_id).where(User.id == user_id))
        entry = AuditLog(
            catering_id=catering_id,
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            ip_address=ip_address,
            user_agent=user_agent[:255] if user_agent else None,
            metadata_json=json.dumps(metadata) if metadata else None,
        )
        db.add(entry)
        db.commit()

    @staticmethod
    def log_rejected(
        db: Session,
        reason: str,
        detail: str = "",
        token_id: int | None = None,
        student_id: int | None = None,
        server_id: int | None = None,
        meal_type: str | None = None,
        ip_address: str | None = None,
        catering_id: int | None = None,
    ) -> None:
        if catering_id is None and server_id is not None:
            catering_id = db.scalar(select(FoodServer.catering_id).where(FoodServer.id == server_id))
        if catering_id is None and student_id is not None:
            catering_id = db.scalar(select(Student.catering_id).where(Student.id == student_id))
        attempt = RejectedScanAttempt(
            catering_id=catering_id or 1,
            token_id=token_id,
            student_id=student_id,
            server_id=server_id,
            meal_type=meal_type,
            reason=reason,
            detail=detail[:255],
            ip_address=ip_address,
        )
        db.add(attempt)
        db.commit()

    @staticmethod
    def is_refresh_revoked(db: Session, jti: str) -> bool:
        return db.scalar(select(RevokedRefreshToken).where(RevokedRefreshToken.jti == jti)) is not None

    @staticmethod
    def revoke_refresh(db: Session, jti: str, user_id: int) -> None:
        if not AuditRepository.is_refresh_revoked(db, jti):
            db.add(RevokedRefreshToken(jti=jti, user_id=user_id))
            db.commit()
