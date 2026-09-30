import base64
import io
import hashlib
from datetime import timedelta

import qrcode
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.core.config import settings
from app.models.serving import MealServing
from app.models.token import DinnerToken, TokenStatus
from app.models.student import Student
from app.models.server import MessServer
from app.repositories.audit_repo import AuditRepository
from app.repositories.dinner_repo import (
    DinnerSessionRepository,
    DinnerTokenRepository,
    MealServingRepository,
)
from app.utils.time_utils import ensure_aware, now_kolkata


def _qr_to_base64_png(data: str) -> str:
    """Generates a QR code PNG as a base64 data URI."""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_L,
        box_size=10,
        border=4,
    )
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    b64 = base64.b64encode(buffer.read()).decode("utf-8")
    return f"data:image/png;base64,{b64}"


class DinnerService:
    @staticmethod
    def get_today_status(db: Session, student: Student) -> dict:
        """Returns the student's dinner eligibility and status for today."""
        session = DinnerSessionRepository.get_today_session(db)
        if not session:
            return {
                "eligible": False,
                "reason": "NO_ACTIVE_SESSION",
                "message": "No dinner session is configured for today.",
                "session": None,
                "token": None,
                "serving": None,
            }

        # Check already served
        serving = MealServingRepository.get_serving_for_student(db, student.id, session.id)
        if serving:
            return {
                "eligible": False,
                "reason": "ALREADY_SERVED",
                "message": "Dinner already received.",
                "session": session,
                "token": None,
                "serving": serving,
            }

        # Check for active token
        active_token = DinnerTokenRepository.get_active_token_for_student(db, student.id, session.id)

        return {
            "eligible": True,
            "reason": "ELIGIBLE",
            "message": "You are eligible for today's dinner.",
            "session": session,
            "token": active_token,
            "serving": None,
        }

    @staticmethod
    def generate_token(db: Session, student: Student, user_id: int, ip_address: str | None) -> dict:
        """Generates a new dinner QR token for the student."""
        if not student.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Your student account is not active."},
            )

        session = DinnerSessionRepository.get_today_session(db)
        if not session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "NO_ACTIVE_SESSION", "message": "No active dinner session found for today."},
            )

        # Block if already served
        serving = MealServingRepository.get_serving_for_student(db, student.id, session.id)
        if serving:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "ALREADY_SERVED", "message": "Dinner has already been received for this session."},
            )

        token, raw_token = DinnerTokenRepository.create_token(db, student.id, session.id)

        AuditRepository.log(
            db=db,
            action="DINNER_TOKEN_GENERATED",
            user_id=user_id,
            entity_type="DinnerToken",
            entity_id=str(token.id),
            ip_address=ip_address,
        )

        qr_image = _qr_to_base64_png(raw_token)

        return {
            "token_id": token.id,
            "raw_token": raw_token,
            "qr_image": qr_image,
            "status": token.status,
            "expires_at": token.expires_at.isoformat(),
            "generated_at": token.generated_at.isoformat(),
            "session_date": str(session.session_date),
            "meal_type": session.meal_type,
        }

    @staticmethod
    def verify_token(db: Session, raw_token: str, server: MessServer, user_id: int, ip_address: str | None) -> dict:
        """Verifies a scanned QR token and returns limited student info (no approval yet)."""
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        token = DinnerTokenRepository.get_by_hash(db, token_hash)

        def _reject(reason: str, action: str, token_id: int | None = None, student_id: int | None = None):
            AuditRepository.log_rejected_attempt(
                db=db, reason=reason, token_id=token_id,
                student_id=student_id, server_id=server.id, ip_address=ip_address,
            )
            AuditRepository.log(db=db, action=action, user_id=user_id, ip_address=ip_address,
                                metadata={"reason": reason, "raw_token_prefix": raw_token[:12]})

        if not token:
            _reject("INVALID_TOKEN", "QR_VERIFICATION_FAILED")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "INVALID_TOKEN", "message": "This QR code is invalid or does not exist."},
            )

        # Expire check (server-side — DB constraint handles the rest)
        if ensure_aware(token.expires_at) < now_kolkata():
            if token.status == TokenStatus.ACTIVE.value:
                token.status = TokenStatus.EXPIRED.value
                db.commit()
            _reject("TOKEN_EXPIRED", "QR_VERIFICATION_FAILED", token.id, token.student_id)
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={"code": "TOKEN_EXPIRED", "message": "This dinner token has expired. Please generate a new one."},
            )

        if token.status == TokenStatus.USED.value:
            _reject("TOKEN_ALREADY_USED", "QR_VERIFICATION_FAILED", token.id, token.student_id)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "TOKEN_ALREADY_USED", "message": "This dinner token has already been used."},
            )

        if token.status in (TokenStatus.EXPIRED.value, TokenStatus.REVOKED.value):
            _reject(f"TOKEN_{token.status}", "QR_VERIFICATION_FAILED", token.id, token.student_id)
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={"code": f"TOKEN_{token.status}", "message": "This token is no longer valid."},
            )

        # Verify today's session
        today_session = DinnerSessionRepository.get_today_session(db)
        if not today_session or token.dinner_session_id != today_session.id:
            _reject("INVALID_DINNER_SESSION", "QR_VERIFICATION_FAILED", token.id, token.student_id)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "INVALID_DINNER_SESSION", "message": "This token is not valid for today's dinner session."},
            )

        student = token.student
        if not student or not student.is_active:
            _reject("STUDENT_INACTIVE", "QR_VERIFICATION_FAILED", token.id, token.student_id)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "This student's account is not active."},
            )

        AuditRepository.log(
            db=db, action="QR_VERIFICATION_SUCCESS", user_id=user_id,
            entity_type="DinnerToken", entity_id=str(token.id), ip_address=ip_address,
        )

        return {
            "token_id": token.id,
            "status": token.status,
            "expires_at": token.expires_at.isoformat(),
            "student_name": student.name,
            "student_id": student.student_id,
            "hostel": student.hostel,
            "block": student.block,
            "room_number": student.room_number,
            "profile_photo": student.profile_photo,
            "dinner_date": str(today_session.session_date),
            "meal_type": today_session.meal_type,
        }

    @staticmethod
    def approve_dinner(
        db: Session, token_id: int, server: MessServer, user_id: int, ip_address: str | None
    ) -> dict:
        """Atomically marks token as USED and creates a MealServing record."""
        # Re-validate everything inside a transaction
        token = db.scalar(select(DinnerToken).where(DinnerToken.id == token_id))

        def _reject(reason: str, student_id: int | None = None):
            AuditRepository.log_rejected_attempt(
                db=db, reason=reason, token_id=token_id,
                student_id=student_id, server_id=server.id, ip_address=ip_address,
            )
            AuditRepository.log(db=db, action="TOKEN_ALREADY_USED" if reason == "TOKEN_ALREADY_USED" else "QR_VERIFICATION_FAILED",
                                user_id=user_id, ip_address=ip_address, metadata={"reason": reason})

        if not token:
            _reject("INVALID_TOKEN")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "INVALID_TOKEN", "message": "Token not found."},
            )

        if ensure_aware(token.expires_at) < now_kolkata():
            token.status = TokenStatus.EXPIRED.value
            db.commit()
            _reject("TOKEN_EXPIRED", token.student_id)
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={"code": "TOKEN_EXPIRED", "message": "Token has expired."},
            )

        if token.status != TokenStatus.ACTIVE.value:
            _reject(f"TOKEN_{token.status}", token.student_id)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": f"TOKEN_{token.status}", "message": f"Token is {token.status}. Cannot approve."},
            )

        today_session = DinnerSessionRepository.get_today_session(db)
        if not today_session or token.dinner_session_id != today_session.id:
            _reject("INVALID_DINNER_SESSION", token.student_id)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "INVALID_DINNER_SESSION", "message": "Token is not for today's session."},
            )

        student = token.student
        if not student or not student.is_active:
            _reject("STUDENT_INACTIVE", token.student_id)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Student is inactive."},
            )

        # ─── ATOMIC APPROVAL TRANSACTION ────────────────────────────────────────
        try:
            # Mark token USED
            token.status = TokenStatus.USED.value
            token.used_at = now_kolkata()
            token.used_by_server_id = server.id
            db.add(token)

            # Create serving record — DB unique constraint prevents race condition duplicates
            serving = MealServing(
                student_id=student.id,
                dinner_session_id=today_session.id,
                token_id=token.id,
                server_id=server.id,
            )
            db.add(serving)
            db.commit()
            db.refresh(serving)
        except (IntegrityError, SQLAlchemyError):
            db.rollback()
            try:
                _reject("TOKEN_ALREADY_USED", student.id)
            except Exception:
                pass
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "TOKEN_ALREADY_USED", "message": "Dinner has already been served for this student. Concurrent request rejected."},
            )

        AuditRepository.log(
            db=db, action="DINNER_APPROVED", user_id=user_id,
            entity_type="MealServing", entity_id=str(serving.id), ip_address=ip_address,
            metadata={"student_id": student.student_id, "server_employee_id": server.employee_id},
        )

        return {
            "serving_id": serving.id,
            "student_name": student.name,
            "student_id": student.student_id,
            "served_at": serving.served_at.isoformat(),
            "dinner_date": str(today_session.session_date),
            "meal_type": today_session.meal_type,
            "server_name": server.name,
        }
