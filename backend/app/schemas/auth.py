from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., description="Student ID, employee ID, or username")
    password: str = Field(..., min_length=1, description="Password")


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    role: str
    user_id: int
    name: str


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class UserProfileResponse(BaseModel):
    id: int
    username: str
    role: str
    is_active: bool
    name: str
    profile_details: dict | None = None
