import json
import secrets
from pathlib import Path
from typing import Any

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    APP_ENV: str = "development"
    APP_NAME: str = "Fastavel Meal Management"
    DEBUG: bool = False

    DATABASE_URL: str = "sqlite:///./fastavel.db"
    DB_SSL_REQUIRED: bool = False
    DB_SSL_CA: str = ""

    JWT_SECRET: str = ""
    JWT_REFRESH_SECRET: str = ""
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # OTP & SMTP Email Configuration (loaded strictly from environment variables)
    OTP_EXPIRY_MINUTES: int = 5
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_COOLDOWN_SECONDS: int = 60

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "Fastavel Meal Management"
    SMTP_USE_TLS: bool = True

    CORS_ORIGINS: list[str] | str = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ]
    TIMEZONE: str = "Asia/Kolkata"

    @field_validator("CORS_ORIGINS", mode="after")
    @classmethod
    def parse_cors(cls, v: Any) -> list[str]:
        if isinstance(v, str):
            v = v.strip()
            if v.startswith("["):
                return json.loads(v)
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        if isinstance(v, list):
            return v
        return ["http://localhost:5173"]

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        is_prod = self.APP_ENV.strip().lower() == "production"
        if is_prod:
            for field_name in ("JWT_SECRET", "JWT_REFRESH_SECRET"):
                val = getattr(self, field_name, "").strip()
                if not val or len(val) < 32 or val.startswith("CHANGE_ME"):
                    raise ValueError(
                        f"{field_name} must be set to a unique secret of at least 32 characters in production."
                    )
            if isinstance(self.CORS_ORIGINS, list) and "*" in self.CORS_ORIGINS:
                raise ValueError("CORS_ORIGINS must not contain '*' wildcard in production.")
        else:
            if not self.JWT_SECRET.strip():
                self.JWT_SECRET = secrets.token_urlsafe(32)
            if not self.JWT_REFRESH_SECRET.strip():
                self.JWT_REFRESH_SECRET = secrets.token_urlsafe(32)
        return self

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
