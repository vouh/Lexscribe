"""Date filtering in the viewer's time zone; rolling windows use exact elapsed time."""

from datetime import UTC, date, datetime, time, timedelta, tzinfo


class DateRange:
    def __init__(self, start: date | None = None, end: date | None = None, tz: tzinfo = UTC,
                 window: timedelta | None = None, *, now: datetime | None = None):
        now = now or datetime.now(UTC)
        self.active = bool(start or end or window)
        self.rolling = bool(window)
        self.lower = now - window if window else datetime.combine(start, time.min, tz).astimezone(UTC) if start else None
        last = min(end or now.astimezone(tz).date(), now.astimezone(tz).date())
        self.upper = now if window else datetime.combine(last + timedelta(days=1), time.min, tz).astimezone(UTC) if self.active else None

    def conditions(self, column):
        return ([column >= self.lower] if self.lower else []) + ([column <= self.upper if self.rolling else column < self.upper] if self.upper else [])

    def contains(self, value: datetime | None) -> bool:
        if not self.active:
            return True
        if value is None:
            return False
        value = value if value.tzinfo else value.replace(tzinfo=UTC)
        return (self.lower is None or value >= self.lower) and (self.upper is None or (value <= self.upper if self.rolling else value < self.upper))
