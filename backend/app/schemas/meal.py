from pydantic import BaseModel, Field


class VerifyQRRequest(BaseModel):
    token: str = Field(..., min_length=10, max_length=256)


class ApproveQRRequest(BaseModel):
    token_id: int = Field(..., gt=0)


class MealConfigUpdateRequest(BaseModel):
    start_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    is_enabled: bool = True
    veg_menu: str = Field(default="", max_length=1000)
    non_veg_menu: str = Field(default="", max_length=1000)
