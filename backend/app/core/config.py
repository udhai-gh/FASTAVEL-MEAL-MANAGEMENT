import json
from typing import Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_ENV: str = "development"
    APP_NAME: str = "Fastavel Meal Management"
    DEBUG: bool = False

    DATABASE_URL: str = "sqlite:///./fastavel.db"

    JWT_SECRET: str = "fastavel_dev_jwt_secret_change_in_production_minimum_32_chars"
    JWT_REFRESH_SECRET: str = "fastavel_dev_refresh_secret_change_in_production_32_chars"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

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

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
