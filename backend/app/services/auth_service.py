from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, object_session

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
from app.models.catering import Catering, CateringAdmin
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.services.email_service import EmailDeliveryError, EmailService
from app.utils.time_utils import ensure_aware, now_kolkata

ROLE_REDIRECT_MAP: dict[str, str] = {
    UserRole.SUPER_ADMIN.value: "/super-admin/dashboard",
    UserRole.STUDENT.value: "/student/dashboard",
    UserRole.FOOD_SERVER.value: "/server/dashboard",
    UserRole.ADMIN.value: "/admin/dashboard",
}


def _redirect_for_role(role: str) -> str:
    return ROLE_REDIRECT_MAP.get(role, "/login")


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        masked_local = local[0] + "*" * max(1, len(local) - 1)
    else:
        masked_local = local[:2] + "*" * min(5, len(local) - 2)
    return f"{masked_local}@{domain}"


def _resolve_display_name(db: Session, user: User) -> str:
    if user.role != UserRole.SUPER_ADMIN.value:
        if not user.catering_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "NO_CATERING_ASSIGNED", "message": "Account is not assigned to any catering."},
            )
        cat = db.scalar(select(Catering).where(Catering.id == user.catering_id))
        if not cat or not cat.is_active or cat.status != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "CATERING_SUSPENDED", "message": "Your catering account is currently suspended or inactive."},
            )
    if user.role == UserRole.STUDENT.value:
        student = UserRepository.get_student_by_user_id(db, user.id)
        if not student or not student.is_active or student.account_status != AccountStatus.ACTIVE.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "STUDENT_INACTIVE", "message": "Student profile is deactivated. Contact administrator."},
            )
        return student.name
    if user.role == UserRole.FOOD_SERVER.value:
        server = UserRepository.get_server_by_user_id(db, user.id)
        if not server or not server.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "SERVER_INACTIVE", "message": "Food server profile is deactivated."},
            )
        return server.name
    if user.role == UserRole.ADMIN.value:
        ca = db.scalar(select(CateringAdmin).where(CateringAdmin.user_id == user.id))
        if ca and ca.name:
            return ca.name
    return user.username


def _validate_active_user(db: Session, user: User | None) -> str:
    if not user or not user.is_active or user.account_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "ACCOUNT_INACTIVE", "message": "Account is deactivated. Contact administrator."},
        )
    return _resolve_display_name(db, user)


def _issue_tokens(user: User, display_name: str, extra: dict | None = None) -> dict:
    catering_name = None
    if user.catering_id:
        sess = object_session(user)
        if sess is not None:
            catering_name = sess.scalar(select(Catering.name).where(Catering.id == user.catering_id))
    data: dict = {
        "otp_required": False,
        "access_token": create_access_token(user.id, user.role, user.username),
        "refresh_token": create_refresh_token(user.id, user.role, user.username),
        "token_type": "bearer",
        "user_id": user.id,
        "role": user.role,
        "catering_id": user.catering_id,
        "catering_name": catering_name,
        "username": user.username,
        "email": user.email,
        "name": display_name,
        "account_status": user.account_status,
        "first_login_completed": user.first_login_completed,
        "is_active": user.is_active,
        "redirect_to": _redirect_for_role(user.role),
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
    }
    if user.role == UserRole.STUDENT.value and user.student:
        st = user.student
        data.update(
            {
                "student_id": st.student_id,
                "email": st.email,
                "department": st.department,
                "hostel_name": st.hostel_name,
                "food_category": st.food_category,
                "first_login_completed": st.first_login_completed,
                "account_status": st.account_status,
            }
        )
    elif user.role == UserRole.FOOD_SERVER.value and user.food_server:
        srv = user.food_server
        data.update(
            {
                "server_code": srv.server_code,
                "email": srv.email,
                "counter_name": srv.counter_name,
            }
        )
    if extra:
        data.update(extra)
    return data


def _otp_challenge_response(user: User, challenge_token: str) -> dict:
    payload: dict = {
        "otp_required": True,
        "challenge_token": challenge_token,
        "username": user.username,
        "role": user.role,
        "masked_email": _mask_email(user.email),
        "expires_in_seconds": settings.OTP_EXPIRY_MINUTES * 60,
        "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
        "message": "OTP sent successfully.",
    }
    if user.role == UserRole.STUDENT.value and user.student:
        payload["student_id"] = user.student.student_id
    return payload


def _create_and_send_otp(db: Session, user: User, purpose: str = "LOGIN") -> tuple[OTPVerification, str]:
    """Invalidate prior unverified OTPs for this purpose, store salted hash of new 6-digit OTP, and email user."""
    now_dt = now_kolkata()
    db.execute(
        update(OTPVerification)
        .where(
            OTPVerification.user_id == user.id,
            OTPVerification.purpose == purpose,
            OTPVerification.verified.is_(False),
            OTPVerification.invalidated.is_(False),
        )
        .values(invalidated=True)
    )

    student = UserRepository.get_student_by_user_id(db, user.id) if user.role == UserRole.STUDENT.value else None
    raw_otp = generate_otp()
    otp_record = OTPVerification(
        user_id=user.id,
        student_id=student.id if student else None,
        purpose=purpose,
        otp_hash=hash_otp(raw_otp),
        expires_at=now_dt + timedelta(minutes=settings.OTP_EXPIRY_MINUTES),
        attempts=0,
        verified=False,
        invalidated=False,
        created_at=now_dt,
    )
    db.add(otp_record)
    db.flush()

    recipient_email = student.email if student and student.email else user.email
    try:
        if purpose == "PASSWORD_RESET":
            EmailService.send_password_reset_otp_email(recipient_email, raw_otp)
        else:
            EmailService.send_otp_email(recipient_email, raw_otp)
    except EmailDeliveryError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "EMAIL_DELIVERY_FAILED", "message": str(exc)},
        ) from exc

    db.commit()
    db.refresh(otp_record)
    challenge = create_otp_challenge_token(user.id, user.role, otp_record.otp_id, purpose=purpose)
    return otp_record, challenge


def _consume_otp_record(
    db: Session,
    challenge_token: str,
    otp: str,
    expected_purpose: str,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> tuple[User, str]:
    payload = decode_otp_challenge_token(challenge_token)
    if not payload or payload.get("purpose", "LOGIN") != expected_purpose:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_CHALLENGE", "message": "OTP session expired or invalid. Please try again."},
        )

    user_id = int(payload["sub"])
    otp_id = int(payload["otp_id"])

    user = UserRepository.get_by_id(db, user_id)
    display_name = _validate_active_user(db, user)
    assert user is not None

    otp_rec = db.scalar(
        select(OTPVerification).where(
            OTPVerification.otp_id == otp_id,
            OTPVerification.user_id == user.id,
            OTPVerification.purpose == expected_purpose,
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
            detail={"code": "TOO_MANY_ATTEMPTS", "message": "Too many incorrect attempts. Please request a new OTP."},
        )

    if not verify_otp_hash(otp, otp_rec.otp_hash):
        otp_rec.attempts += 1
        remaining = settings.OTP_MAX_ATTEMPTS - otp_rec.attempts
        if remaining <= 0:
            otp_rec.invalidated = True
            db.commit()
            AuditRepository.log(
                db=db,
                action="OTP_LOCKED",
                user_id=user.id,
                entity_type="OTPVerification",
                entity_id=str(otp_rec.otp_id),
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"purpose": expected_purpose},
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={"code": "TOO_MANY_ATTEMPTS", "message": "Too many incorrect attempts. Please request a new OTP."},
            )
        db.commit()
        AuditRepository.log(
            db=db,
            action="OTP_FAILED",
            user_id=user.id,
            entity_type="OTPVerification",
            entity_id=str(otp_rec.otp_id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"attempts": otp_rec.attempts, "purpose": expected_purpose},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_OTP", "message": f"Invalid OTP. {remaining} attempt(s) remaining."},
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

    return user, display_name


class AuthService:
    @staticmethod
    def register_student(
        db: Session,
        student_id: str,
        name: str,
        email: str | None,
        department: str,
        hostel_name: str,
        password: str,
        ip_address: str | None = None,
    ) -> dict:
        sid = student_id.strip().upper()
        clean_email = UserRepository.format_student_email(sid, email)

        if (
            UserRepository.get_by_username_ci(db, sid)
            or UserRepository.get_by_email_ci(db, clean_email)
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
                catering_id=1,
                username=sid,
                email=clean_email,
                password_hash=pw_hash,
                role=UserRole.STUDENT.value,
                account_status=AccountStatus.ACTIVE.value,
                first_login_completed=False,
                is_active=True,
            )
            db.add(user)
            db.flush()

            student = Student(
                catering_id=1,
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
        expected_role: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        clean_username = username.strip()
        user = UserRepository.get_by_username_ci(db, clean_username)
        if not user and (expected_role is None or expected_role == UserRole.STUDENT.value):
            student_match = UserRepository.get_student_by_student_id(db, clean_username)
            user = student_match.user if student_match else None
        if not user:
            user = UserRepository.get_by_email_ci(db, clean_username)

        password_valid = False
        if user:
            if user.role == UserRole.STUDENT.value and user.student and user.student.password_hash:
                if user.student.password_hash == user.password_hash:
                    password_valid = verify_password(password, user.password_hash)
                else:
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
                detail={"code": "INVALID_CREDENTIALS", "message": "Invalid username or password."},
            )

        if expected_role and user.role != expected_role:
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

        display_name = _validate_active_user(db, user)

        # Keep first_login_completed synchronized for student and user records
        first_login_done = user.first_login_completed or (
            bool(user.student and user.student.first_login_completed)
        )

        # Super Admins, Admins, and Food Servers never require email OTP; Students skip OTP only on first login
        if (
            user.role in (UserRole.SUPER_ADMIN.value, UserRole.ADMIN.value, UserRole.FOOD_SERVER.value)
            or not first_login_done
        ):
            if not first_login_done:
                user.first_login_completed = True
                if user.role == UserRole.STUDENT.value and user.student:
                    user.student.first_login_completed = True
            user.last_login_at = now_kolkata()
            db.commit()

            AuditRepository.log(
                db=db,
                action="LOGIN_SUCCESS_FIRST_LOGIN" if not first_login_done else "LOGIN_SUCCESS",
                user_id=user.id,
                entity_type="User",
                entity_id=str(user.id),
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"role": user.role, "username": user.username},
            )
            return _issue_tokens(user, display_name, extra={"first_login": not first_login_done})

        # Second & subsequent logins for Student & Food Server: send 6-digit OTP to registered email
        otp_rec, challenge_token = _create_and_send_otp(db, user, purpose="LOGIN")
        AuditRepository.log(
            db=db,
            action="LOGIN_OTP_SENT",
            user_id=user.id,
            entity_type="OTPVerification",
            entity_id=str(otp_rec.otp_id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "username": user.username},
        )
        return _otp_challenge_response(user, challenge_token)

    @staticmethod
    def verify_otp(
        db: Session,
        challenge_token: str,
        otp: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        user, display_name = _consume_otp_record(
            db=db,
            challenge_token=challenge_token,
            otp=otp,
            expected_purpose="LOGIN",
            ip_address=ip_address,
            user_agent=user_agent,
        )
        user.last_login_at = now_kolkata()
        db.commit()

        AuditRepository.log(
            db=db,
            action="LOGIN_SUCCESS_OTP",
            user_id=user.id,
            entity_type="User",
            entity_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "username": user.username},
        )
        return _issue_tokens(user, display_name, extra={"first_login": False})

    @staticmethod
    def resend_otp(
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

        purpose = payload.get("purpose", "LOGIN")
        user_id = int(payload["sub"])
        user = UserRepository.get_by_id(db, user_id)
        _validate_active_user(db, user)
        assert user is not None

        latest = db.scalar(
            select(OTPVerification)
            .where(OTPVerification.user_id == user.id, OTPVerification.purpose == purpose)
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

        otp_rec, new_challenge = _create_and_send_otp(db, user, purpose=purpose)
        AuditRepository.log(
            db=db,
            action="LOGIN_OTP_RESENT",
            user_id=user.id,
            entity_type="OTPVerification",
            entity_id=str(otp_rec.otp_id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "purpose": purpose},
        )
        return _otp_challenge_response(user, new_challenge)

    @staticmethod
    def verify_student_otp(
        db: Session,
        challenge_token: str,
        otp: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        return AuthService.verify_otp(db, challenge_token, otp, ip_address, user_agent)

    @staticmethod
    def resend_student_otp(
        db: Session,
        challenge_token: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        return AuthService.resend_otp(db, challenge_token, ip_address, user_agent)

    @staticmethod
    def request_password_reset(
        db: Session,
        identifier: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        clean_id = identifier.strip()
        user = UserRepository.get_by_username_ci(db, clean_id) or UserRepository.get_by_email_ci(db, clean_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "USER_NOT_FOUND", "message": "No account found with that username or email."},
            )
        _validate_active_user(db, user)

        otp_rec, challenge_token = _create_and_send_otp(db, user, purpose="PASSWORD_RESET")
        AuditRepository.log(
            db=db,
            action="PASSWORD_RESET_OTP_SENT",
            user_id=user.id,
            entity_type="OTPVerification",
            entity_id=str(otp_rec.otp_id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "username": user.username},
        )
        return {
            "challenge_token": challenge_token,
            "username": user.username,
            "masked_email": _mask_email(user.email),
            "expires_in_seconds": settings.OTP_EXPIRY_MINUTES * 60,
            "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            "message": "Password reset OTP sent to your registered email.",
        }

    @staticmethod
    def reset_password(
        db: Session,
        challenge_token: str,
        otp: str,
        new_password: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        user, _ = _consume_otp_record(
            db=db,
            challenge_token=challenge_token,
            otp=otp,
            expected_purpose="PASSWORD_RESET",
            ip_address=ip_address,
            user_agent=user_agent,
        )
        new_hash = hash_password(new_password)
        user.password_hash = new_hash
        if user.role == UserRole.STUDENT.value and user.student:
            user.student.password_hash = new_hash
        db.commit()

        AuditRepository.log(
            db=db,
            action="PASSWORD_RESET_COMPLETED",
            user_id=user.id,
            entity_type="User",
            entity_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "username": user.username},
        )
        return {"username": user.username, "reset": True}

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
        if not user or not user.is_active or user.account_status != AccountStatus.ACTIVE.value:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "ACCOUNT_INACTIVE", "message": "User account is inactive."},
            )

        if jti:
            AuditRepository.revoke_refresh(db, jti, user.id)

        display_name = _resolve_display_name(db, user)
        return _issue_tokens(user, display_name)

    @staticmethod
    def change_password(
        db: Session,
        user: User,
        current_password: str,
        new_password: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict:
        if not verify_password(current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "INVALID_CURRENT_PASSWORD", "message": "Current password is incorrect."},
            )
        new_hash = hash_password(new_password)
        user.password_hash = new_hash
        if user.role == UserRole.STUDENT.value and user.student:
            user.student.password_hash = new_hash
        db.commit()

        AuditRepository.log(
            db=db,
            action="PASSWORD_CHANGED",
            user_id=user.id,
            entity_type="User",
            entity_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
            metadata={"role": user.role, "username": user.username},
        )
        return {"username": user.username, "changed": True}

    @staticmethod
    def logout(db: Session, refresh_token: str | None, user_id: int | None) -> None:
        if refresh_token:
            payload = decode_refresh_token(refresh_token)
            if payload and payload.get("jti"):
                AuditRepository.revoke_refresh(db, payload["jti"], int(payload["sub"]))
        if user_id:
            AuditRepository.log(db=db, action="LOGOUT", user_id=user_id)
