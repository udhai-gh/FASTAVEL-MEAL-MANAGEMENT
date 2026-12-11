from pydantic import BaseModel, Field, field_validator

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class StudentCreateRequest(BaseModel):
    student_id: str = Field(..., min_length=2, max_length=40)
    name: str = Field(..., min_length=2, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    department: str = Field(..., min_length=1, max_length=100)
    hostel_name: str = Field(..., min_length=1, max_length=100)
    food_category: str = Field(..., pattern=r"^(VEG|NON_VEG)$")
    password: str | None = Field(default=None, max_length=128)

    @field_validator("password")
    @classmethod
    def validate_optional_password(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if len(clean) < 6:
            raise ValueError("Password must be at least 6 characters when provided.")
        return clean


class StudentUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    department: str | None = Field(default=None, min_length=1, max_length=100)
    hostel_name: str | None = Field(default=None, min_length=1, max_length=100)
    food_category: str | None = Field(default=None, pattern=r"^(VEG|NON_VEG)$")
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)
    profile_photo_url: str | None = Field(default=None, max_length=750000)
    remove_photo: bool = False


class ServerCreateRequest(BaseModel):
    server_code: str = Field(..., min_length=2, max_length=40)
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    name: str = Field(..., min_length=2, max_length=120)
    counter_name: str = Field(default="Main Counter", min_length=2, max_length=80)
    password: str = Field(..., min_length=6, max_length=128)


class ServerUpdateRequest(BaseModel):
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    name: str | None = Field(default=None, min_length=2, max_length=120)
    counter_name: str | None = Field(default=None, min_length=2, max_length=80)
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)


class StudentBulkDeleteRequest(BaseModel):
    student_ids: list[int] = Field(..., min_length=1, max_length=1000)

    @field_validator("student_ids")
    @classmethod
    def validate_positive_ids(cls, value: list[int]) -> list[int]:
        deduped = list(dict.fromkeys(value))
        if not deduped or any(sid <= 0 for sid in deduped):
            raise ValueError("All selected student IDs must be positive integers.")
        return deduped
