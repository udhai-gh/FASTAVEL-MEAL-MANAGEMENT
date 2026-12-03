import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.core.config import settings


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def generate_otp() -> str:
    """Generate a cryptographically secure random 6-digit OTP."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(raw_otp: str) -> str:
    """Hash an OTP with a per-record random salt using HMAC-SHA256."""
    salt = secrets.token_hex(16)
    digest = hmac.new(
        settings.JWT_SECRET.encode("utf-8"),
        f"{salt}:{raw_otp.strip()}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{salt}${digest}"


def verify_otp_hash(raw_otp: str, stored_hash: str) -> bool:
    """Constant-time verification of a raw OTP against its salted HMAC hash."""
    try:
        salt, expected_digest = stored_hash.split("$", 1)
    except ValueError:
        return False
    actual_digest = hmac.new(
        settings.JWT_SECRET.encode("utf-8"),
        f"{salt}:{raw_otp.strip()}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(actual_digest, expected_digest)


def create_access_token(user_id: int, role: str, username: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "username": username,
        "type": "access",
        "jti": uuid.uuid4().hex,
        "iat": now,
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")


def create_refresh_token(user_id: int, role: str, username: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "username": username,
        "type": "refresh",
        "jti": uuid.uuid4().hex,
        "iat": now,
        "exp": now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    }
    return jwt.encode(payload, settings.JWT_REFRESH_SECRET, algorithm="HS256")


def create_otp_challenge_token(user_id: int, role: str, otp_id: int, purpose: str = "LOGIN") -> str:
    """Short-lived challenge token bound to a specific OTP verification record (never contains the OTP)."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "otp_id": otp_id,
        "purpose": purpose,
        "type": "otp_challenge",
        "jti": uuid.uuid4().hex,
        "iat": now,
        "exp": now + timedelta(minutes=settings.OTP_EXPIRY_MINUTES + 5),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])
        if payload.get("type") != "access":
            return None
        return payload
    except jwt.PyJWTError:
        return None


def decode_refresh_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_REFRESH_SECRET, algorithms=["HS256"])
        if payload.get("type") != "refresh":
            return None
        return payload
    except jwt.PyJWTError:
        return None


def decode_otp_challenge_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])
        if payload.get("type") != "otp_challenge":
            return None
        return payload
    except jwt.PyJWTError:
        return None
