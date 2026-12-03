from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_otp_challenge_token,
    create_refresh_token,
    decode_otp_challenge_token,
    decode_refresh_token,
    generate_otp,
    hash_otp,
    hash_password,
    verify_otp_hash,
    verify_password,
)
from app.models.auth_otp import OTPVerification
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.services.email_service import EmailDeliveryError, EmailService
from app.utils.time_utils import ensure_aware, now_kolkata


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        masked_local = local[0] + "*" * max(1, len(local) - 1)
    else:
        masked_local = local[:2] + "*" * min(5, len(local) - 2)
    return f"{masked_local}@{domain}"


def _issue_tokens(user: User, display_name: str, extra: dict | None = None) -> dict:
    data = {
        "otp_required": False,
        "access_token": create_access_token(user.id, user.role, user.username),
        "refresh_token": create_refresh_token(user.id, user.role, user.username),
        "token_type": "bearer",
        "role": user.role,
        "username": user.username,
        "name": display_name,
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
    }
    if extra:
        data.update(extra)
    return data


def _create_and_send_otp(db: Session, student: Student, user: User) -> tuple[OTPVerification, str]:
    """Invalidate prior unverified OTPs, store salted hash of new 6-digit OTP, and send email."""
    now_dt = now_kolkata()
    db.execute(
        update(OTPVerification)
        .where(
            OTPVerification.student_id == student.id,
            OTPVerification.verified.is_(False),
            OTPVerification.invalidated.is_(False),
        )
        .values(invalidated=True)
    )

    raw_otp = generate_otp()
    otp_record = OTPVerification(
        student_id=student.id,
        otp_hash=hash_otp(raw_otp),
        expires_at=now_dt + timedelta(minutes=settings.OTP_EXPIRY_MINUTES),
        attempts=0,
        verified=False,
        invalidated=False,
        created_at=now_dt,
    )
    db.add(otp_record)
    db.flush()

    try:
        EmailService.send_otp_email(student.email, raw_otp)
    except EmailDeliveryError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "EMAIL_DELIVERY_FAILED", "message": str(exc)},
        ) from exc

    db.commit()
    db.refresh(otp_record)
    challenge = create_otp_challenge_token(user.id, student.id, otp_record.otp_id)
    return otp_record, challenge


class AuthService:
    @staticmethod
    def register_student(
        db: Session,
        student_id: str,
        name: str,
        email: str,
        department: str,
        hostel_name: str,
        password: str,
        ip_address: str | None = None,
    ) -> dict:
        sid = student_id.strip().upper()
        clean_email = email.strip().lower()

        # Backend duplicate prevention for both Student ID and Email
        if (
            UserRepository.get_by_username(db, sid)
            or UserRepository.get_student_by_student_id(db, sid)
            or UserRepository.get_student_by_email(db, clean_email)
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_ACCOUNT",
                    "message": "An account already exists with this Student ID or email address.",
                },
            )

        pw_hash = hash_password(password)
        try:
            user = User(
                username=sid,
                password_hash=pw_hash,
                role=UserRole.STUDENT.value,
                is_active=True,
            )
            db.add(user)
            db.flush()

            student = Student(
                user_id=user.id,
                student_id=sid,
                email=clean_email,
                password_hash=pw_hash,
                name=name.strip(),
                department=department.strip(),
                hostel_name=hostel_name.strip(),
                food_category=FoodCategory.VEG.value,
                first_login_completed=False,
                account_status=AccountStatus.ACTIVE.value,
                is_active=True,
            )
            db.add(student)
            db.commit()
            db.refresh(student)
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_ACCOUNT",
                    "message": "An account already exists with this Student ID or email address.",
                },
            ) from exc

        AuditRepository.log(
            db=db,
            action="STUDENT_REGISTERED",
            user_id=user.id,
            entity_type="Student",
            entity_id=str(student.id),
            ip_address=ip_address,
            metadata={"student_id": sid},
        )

        return {
            "id": student.id,
            "student_id": student.student_id,
            "name": student.name,
            "email": student.email,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "first_login_completed": student.first_login_completed,
        }

    @staticmethod
    def authenticate(
        db: Session,
        username: str,
        password: str,
        expected_role: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        clean_username = username.strip()
        user: User | None = None

        if expected_role == UserRole.STUDENT.value:
            student_match = UserRepository.get_student_by_student_id(db, clean_username)
            user = student_match.user if student_match else UserRepository.get_by_username(db, clean_username.upper())
        else:
            user = UserRepository.get_by_username(db, clean_username)

        password_valid = False
        if user:
            if expected_role == UserRole.STUDENT.value and user.student and user.student.password_hash:
                password_valid = verify_password(password, user.student.password_hash) or verify_password(
                    password, user.password_hash
                )
            else:
                password_valid = verify_password(password, user.password_hash)

        if not user or not password_valid:
            AuditRepository.log(
                db=db,
                action="LOGIN_FAILED",
                user_id=user.id if user else None,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"username": clean_username, "expected_role": expected_role},
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CREDENTIALS", "message": "Invalid credentials."},
            )

        if user.role != expected_role:
            AuditRepository.log(
                db=db,
                action="LOGIN_ROLE_MISMATCH",
                user_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"actual_role": user.role, "expected_role": expected_role},
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "ROLE_MISMATCH", "message": "Please sign in through your assigned role portal."},
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "ACCOUNT_INACTIVE", "message": "Account is deactivated. Contact administrator."},
            )

        if user.role == UserRole.STUDENT.value:
            student = UserRepository.get_student_by_user_id(db, user.id)
            if not student or not student.is_active or student.account_status != AccountStatus.ACTIVE.value:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "STUDENT_INACTIVE", "message": "Student profile is deactivated. Contact administrator."},
                )

            # First-time login: allow direct sign-in without OTP, then mark first_login_completed=True
            if not student.first_login_completed:
                student.first_login_completed = True
                user.last_login_at = now_kolkata()
                db.commit()

                AuditRepository.log(
                    db=db,
                    action="LOGIN_SUCCESS_FIRST_LOGIN",
                    user_id=user.id,
                    entity_type="Student",
                    entity_id=str(student.id),
                    ip_address=ip_address,
                    user_agent=user_agent,
                    metadata={"student_id": student.student_id},
                )
                return _issue_tokens(user, student.name, extra={"first_login": True})

            # Second & subsequent logins: send 6-digit OTP to registered email
            otp_rec, challenge_token = _create_and_send_otp(db, student, user)
            AuditRepository.log(
                db=db,
                action="LOGIN_OTP_SENT",
                user_id=user.id,
                entity_type="OTPVerification",
                entity_id=str(otp_rec.otp_id),
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"student_id": student.student_id},
            )
            return {
                "otp_required": True,
                "challenge_token": challenge_token,
                "student_id": student.student_id,
                "masked_email": _mask_email(student.email),
                "expires_in_seconds": settings.OTP_EXPIRY_MINUTES * 60,
                "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
                "message": "OTP sent successfully.",
            }

        display_name = user.username
        if user.role == UserRole.FOOD_SERVER.value:
            server = UserRepository.get_server_by_user_id(db, user.id)
            if not server or not server.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "SERVER_INACTIVE", "message": "Food server profile is deactivated."},
                )
            display_name = server.name

        user.last_login_at = now_kolkata()
        db.commit()

        AuditRepository.log(
            db=db,
            action="LOGIN_SUCCESS",
            user_id=user.id,
            entity_type="User",
            entity_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return _issue_tokens(user, display_name)

    @staticmethod
    def verify_student_otp(
        db: Session,
        challenge_token: str,
        otp: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        payload = decode_otp_challenge_token(challenge_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CHALLENGE", "message": "OTP session expired or invalid. Please log in again."},
            )

        user_id = int(payload["sub"])
        student_db_id = int(payload["student_db_id"])
        otp_id = int(payload["otp_id"])

        user = UserRepository.get_by_id(db, user_id)
        student = UserRepository.get_student_by_user_id(db, user_id)
        if (
            not user
            or not user.is_active
            or not student
            or student.id != student_db_id
            or not student.is_active
            or student.account_status != AccountStatus.ACTIVE.value
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Student account is inactive."},
            )

        otp_rec = db.scalar(
            select(OTPVerification).where(
                OTPVerification.otp_id == otp_id,
                OTPVerification.student_id == student.id,
            )
        )
        if not otp_rec or otp_rec.invalidated:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "OTP_INVALIDATED", "message": "This OTP is no longer valid. Please request a new OTP."},
            )

        if otp_rec.verified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "OTP_ALREADY_USED", "message": "This OTP has already been used. Please sign in again."},
            )

        if ensure_aware(otp_rec.expires_at) < now_kolkata():
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={"code": "OTP_EXPIRED", "message": "OTP expired. Please request a new OTP."},
            )

        if otp_rec.attempts >= settings.OTP_MAX_ATTEMPTS:
            otp_rec.invalidated = True
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "TOO_MANY_ATTEMPTS",
                    "message": "Too many incorrect attempts. Please request a new OTP.",
                },
            )

        if not verify_otp_hash(otp, otp_rec.otp_hash):
            otp_rec.attempts += 1
            remaining = settings.OTP_MAX_ATTEMPTS - otp_rec.attempts
            if remaining <= 0:
                otp_rec.invalidated = True
                db.commit()
                AuditRepository.log(
                    db=db,
                    action="LOGIN_OTP_LOCKED",
                    user_id=user.id,
                    entity_type="OTPVerification",
                    entity_id=str(otp_rec.otp_id),
                    ip_address=ip_address,
                    user_agent=user_agent,
                )
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "code": "TOO_MANY_ATTEMPTS",
                        "message": "Too many incorrect attempts. Please request a new OTP.",
                    },
                )
            db.commit()
            AuditRepository.log(
                db=db,
                action="LOGIN_OTP_FAILED",
                user_id=user.id,
                entity_type="OTPVerification",
                entity_id=str(otp_rec.otp_id),
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"attempts": otp_rec.attempts},
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_OTP",
                    "message": f"Invalid OTP. {remaining} attempt(s) remaining.",
                },
            )

        # Atomic single-use OTP consumption
        updated = db.execute(
            update(OTPVerification)
            .where(
                OTPVerification.otp_id == otp_rec.otp_id,
                OTPVerification.verified.is_(False),
                OTPVerification.invalidated.is_(False),
            )
            .values(verified=True)
        )
        if updated.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "OTP_ALREADY_USED", "message": "This OTP has already been used."},
            )

        user.last_login_at = now_kolkata()
        db.commit()

        AuditRepository.log(
            db=db,
            action="LOGIN_SUCCESS_OTP",
            user_id=user.id,
            entity_type="Student",
            entity_id=str(student.id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"student_id": student.student_id},
        )

        return _issue_tokens(user, student.name, extra={"first_login": False})

    @staticmethod
    def resend_student_otp(
        db: Session,
        challenge_token: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        payload = decode_otp_challenge_token(challenge_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CHALLENGE", "message": "OTP session expired. Please sign in again."},
            )

        user_id = int(payload["sub"])
        student_db_id = int(payload["student_db_id"])

        user = UserRepository.get_by_id(db, user_id)
        student = UserRepository.get_student_by_user_id(db, user_id)
        if (
            not user
            or not user.is_active
            or not student
            or student.id != student_db_id
            or not student.is_active
            or student.account_status != AccountStatus.ACTIVE.value
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Student account is inactive."},
            )

        latest = db.scalar(
            select(OTPVerification)
            .where(OTPVerification.student_id == student.id)
            .order_by(OTPVerification.otp_id.desc())
        )
        if latest:
            elapsed = (now_kolkata() - ensure_aware(latest.created_at)).total_seconds()
            if elapsed < settings.OTP_RESEND_COOLDOWN_SECONDS:
                wait_sec = max(1, int(settings.OTP_RESEND_COOLDOWN_SECONDS - elapsed))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "code": "OTP_COOLDOWN",
                        "message": f"Please wait {wait_sec} seconds before requesting a new OTP.",
                    },
                )

        otp_rec, new_challenge = _create_and_send_otp(db, student, user)
        AuditRepository.log(
            db=db,
            action="LOGIN_OTP_RESENT",
            user_id=user.id,
            entity_type="OTPVerification",
            entity_id=str(otp_rec.otp_id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"student_id": student.student_id},
        )
        return {
            "otp_required": True,
            "challenge_token": new_challenge,
            "student_id": student.student_id,
            "masked_email": _mask_email(student.email),
            "expires_in_seconds": settings.OTP_EXPIRY_MINUTES * 60,
            "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            "message": "OTP sent successfully.",
        }

    @staticmethod
    def refresh(db: Session, refresh_token: str) -> dict:
        payload = decode_refresh_token(refresh_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_REFRESH_TOKEN", "message": "Refresh token is invalid or expired."},
            )

        jti = payload.get("jti")
        if jti and AuditRepository.is_refresh_revoked(db, jti):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "TOKEN_REVOKED", "message": "Session has been signed out."},
            )

        user_id = int(payload["sub"])
        user = UserRepository.get_by_id(db, user_id)
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "ACCOUNT_INACTIVE", "message": "User account is inactive."},
            )

        if jti:
            AuditRepository.revoke_refresh(db, jti, user.id)

        display_name = user.username
        if user.role == UserRole.STUDENT.value and user.student:
            display_name = user.student.name
        elif user.role == UserRole.FOOD_SERVER.value and user.food_server:
            display_name = user.food_server.name

        return _issue_tokens(user, display_name)

    @staticmethod
    def logout(db: Session, refresh_token: str | None, user_id: int | None) -> None:
        if refresh_token:
            payload = decode_refresh_token(refresh_token)
            if payload and payload.get("jti"):
                AuditRepository.revoke_refresh(db, payload["jti"], int(payload["sub"]))
        if user_id:
            AuditRepository.log(db=db, action="LOGOUT", user_id=user_id)
