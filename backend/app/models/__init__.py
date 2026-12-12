from app.core.database import Base
from app.models.audit import AuditLog, RejectedScanAttempt, RevokedRefreshToken
from app.models.auth_otp import OTPVerification
from app.models.meal import (
    MEAL_LABELS,
    MEAL_ORDER,
    WEEKDAY_NAMES,
    DateMealMenu,
    MealCollection,
    MealSession,
    MealSessionConfig,
    MealToken,
    MealTransaction,
    MealTransactionStatus,
    MealType,
    TokenStatus,
    WeeklyMenuEntry,
)
from app.models.catering import Catering, CateringAdmin, PlatformSetting, Role
from app.models.photo_collection import PendingStudentPhoto, PhotoCollectionLink
from app.models.registration import (
    AcademicYearOption,
    DepartmentOption,
    HostelOption,
    PendingStudentRegistration,
)
from app.models.server import FoodServer
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole

__all__ = [
    "MEAL_LABELS",
    "MEAL_ORDER",
    "WEEKDAY_NAMES",
    "AcademicYearOption",
    "AccountStatus",
    "AuditLog",
    "Base",
    "Catering",
    "CateringAdmin",
    "DateMealMenu",
    "DepartmentOption",
    "FoodCategory",
    "FoodServer",
    "HostelOption",
    "MealCollection",
    "MealSession",
    "MealSessionConfig",
    "MealToken",
    "MealTransaction",
    "MealTransactionStatus",
    "MealType",
    "OTPVerification",
    "PendingStudentPhoto",
    "PendingStudentRegistration",
    "PhotoCollectionLink",
    "PlatformSetting",
    "RejectedScanAttempt",
    "RevokedRefreshToken",
    "Role",
    "Student",
    "TokenStatus",
    "User",
    "UserRole",
    "WeeklyMenuEntry",
]
