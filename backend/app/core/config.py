from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_ENV: str = "development"
    APP_NAME: str = "Smart Hostel Mess Authentication & Duplicate Meal Prevention System"
    DEBUG: bool = True

    # Database
    DATABASE_URL: str = "mysql+pymysql://mess_user:mess_secure_password_2026@127.0.0.1:3306/mess_db"

    # JWT Authentication
    JWT_SECRET: str = "super_secret_jwt_key_smart_mess_auth_2026_prod_minimum_32_chars"
    JWT_REFRESH_SECRET: str = "super_secret_refresh_jwt_key_smart_mess_auth_2026_refresh_secret_32_chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # QR Token Security
    QR_EXPIRY_MINUTES: int = 5

    # CORS
    CORS_ORIGINS: str | list[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ]

    # Business Timezone (Indian hostel environment)
    TIMEZONE: str = "Asia/Kolkata"

    # Rate Limiting
    RATE_LIMIT_LOGIN: str = "5/minute"
    RATE_LIMIT_QR: str = "60/minute"

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | list[str]) -> list[str]:
        if isinstance(v, str):
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


settings = Settings()
