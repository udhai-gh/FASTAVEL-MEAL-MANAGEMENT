from datetime import datetime
import pytz
from app.core.config import settings

tz = pytz.timezone(settings.TIMEZONE)


def now_kolkata() -> datetime:
    """Returns current timezone-aware datetime in Asia/Kolkata."""
    return datetime.now(tz)


def today_kolkata():
    """Returns current date in Asia/Kolkata."""
    return datetime.now(tz).date()


def time_kolkata():
    """Returns current time in Asia/Kolkata."""
    return datetime.now(tz).time()


def ensure_aware(dt: datetime) -> datetime:
    """
    Ensures a datetime is timezone-aware in Asia/Kolkata.
    SQLite returns naive datetimes; MySQL returns tz-aware.
    This makes comparisons safe in both environments.
    """
    if dt is None:
        return dt
    if dt.tzinfo is None:
        return tz.localize(dt)
    return dt
