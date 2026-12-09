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


class WeeklyMenuCellInput(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)
    meal_type: str = Field(..., pattern=r"^(BREAKFAST|LUNCH|SNACKS|DINNER)$")
    meal_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    regular_dish: str = Field(default="", max_length=500)
    veg_dish: str = Field(default="", max_length=500)
    non_veg_dish: str = Field(default="", max_length=500)
    veg_special_dish: str = Field(default="", max_length=255)
    non_veg_special_dish: str = Field(default="", max_length=255)
    special_dish: str = Field(default="", max_length=255)
    special_dish_available: bool = False


class WeeklyTimetableSaveRequest(BaseModel):
    entries: list[WeeklyMenuCellInput] = Field(..., min_length=1, max_length=28)
    publish: bool = True


class DateMealMenuRequest(BaseModel):
    meal_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_type: str = Field(..., pattern=r"^(BREAKFAST|LUNCH|SNACKS|DINNER)$")
    veg_dish: str = Field(default="", max_length=500)
    non_veg_dish: str = Field(default="", max_length=500)
    description: str = Field(default="", max_length=1000)


class GenerateMealTokensRequest(BaseModel):
    meal_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_type: str = Field(..., pattern=r"^(BREAKFAST|LUNCH|SNACKS|DINNER)$")

