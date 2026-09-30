from datetime import timedelta

import bcrypt
import jwt

from app.core.config import settings
from app.utils.time_utils import now_kolkata


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plain password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    """Hashes a password securely using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def create_token(
    subject: str,
    role: str,
    secret_key: str,
    expires_delta: timedelta,
    token_type: str = "access",
) -> str:
    """Creates a signed JWT with subject, role, type, and expiration."""
    issued_at = now_kolkata()
    expire = issued_at + expires_delta
    payload = {
        "sub": subject,
        "role": role,
        "type": token_type,
        "iat": int(issued_at.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, secret_key, algorithm=settings.JWT_ALGORITHM)


def create_access_token(user_id: int, role: str) -> str:
    return create_token(
        subject=str(user_id),
        role=role,
        secret_key=settings.JWT_SECRET,
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        token_type="access",
    )


def create_refresh_token(user_id: int, role: str) -> str:
    return create_token(
        subject=str(user_id),
        role=role,
        secret_key=settings.JWT_REFRESH_SECRET,
        expires_delta=timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        token_type="refresh",
    )


def decode_token(token: str, secret_key: str) -> dict | None:
    """Decodes and validates a JWT token. Returns None on any failure."""
    try:
        return jwt.decode(
            token,
            secret_key,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except (jwt.PyJWTError, Exception):
        return None
