import json
from typing import Any
from sqlalchemy.orm import Session
from app.models.audit import AuditLog
from app.models.rejected import RejectedAttempt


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
        metadata: dict[str, Any] | None = None,
    ) -> AuditLog:
        # Prevent logging sensitive fields
        sanitized_meta = None
        if metadata:
            sanitized = {k: v for k, v in metadata.items() if "password" not in k.lower() and "secret" not in k.lower() and "token" not in k.lower()}
            sanitized_meta = json.dumps(sanitized)

        entry = AuditLog(
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id else None,
            ip_address=ip_address,
            user_agent=user_agent,
            metadata_json=sanitized_meta,
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)
        return entry

    @staticmethod
    def log_rejected_attempt(
        db: Session,
        reason: str,
        token_id: int | None = None,
        student_id: int | None = None,
        server_id: int | None = None,
        ip_address: str | None = None,
    ) -> RejectedAttempt:
        attempt = RejectedAttempt(
            token_id=token_id,
            student_id=student_id,
            server_id=server_id,
            reason=reason,
            ip_address=ip_address,
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        return attempt
