from pydantic import BaseModel, Field

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class StudentCreateRequest(BaseModel):
    student_id: str = Field(..., min_length=2, max_length=40)
    name: str = Field(..., min_length=2, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    department: str = Field(..., min_length=2, max_length=100)
    hostel_name: str = Field(..., min_length=2, max_length=100)
    food_category: str = Field(..., pattern=r"^(VEG|NON_VEG)$")
    password: str = Field(..., min_length=6, max_length=128)


class StudentUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    department: str | None = Field(default=None, min_length=2, max_length=100)
    hostel_name: str | None = Field(default=None, min_length=2, max_length=100)
    food_category: str | None = Field(default=None, pattern=r"^(VEG|NON_VEG)$")
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)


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
