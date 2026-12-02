from datetime import date, datetime, time

import pytz

from app.core.config import settings

KOLKATA_TZ = pytz.timezone(settings.TIMEZONE)


def now_kolkata() -> datetime:
    """Current timezone-aware datetime in Asia/Kolkata."""
    return datetime.now(KOLKATA_TZ)


def today_kolkata() -> date:
    """Current calendar date in Asia/Kolkata."""
    return now_kolkata().date()


def current_time_kolkata() -> time:
    """Current wall-clock time (naive time object) in Asia/Kolkata."""
    return now_kolkata().timetz().replace(tzinfo=None)


def combine_kolkata(d: date, t: time) -> datetime:
    """Combine date and time localized to Asia/Kolkata."""
    return KOLKATA_TZ.localize(datetime.combine(d, t))


def ensure_aware(dt: datetime) -> datetime:
    """Attach Asia/Kolkata timezone if SQLite returned a naive datetime."""
    if dt.tzinfo is None:
        return KOLKATA_TZ.localize(dt)
    return dt.astimezone(KOLKATA_TZ)


def format_time_12h(t: time) -> str:
    """Format a time object cleanly as e.g. '7:00 AM' or '11:45 AM'."""
    hour = t.hour % 12 or 12
    period = "AM" if t.hour < 12 else "PM"
    return f"{hour}:{t.minute:02d} {period}"


def format_time_24h(t: time) -> str:
    """Format a time object as HH:MM."""
    return f"{t.hour:02d}:{t.minute:02d}"
