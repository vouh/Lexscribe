"""One validated date-range contract for finance and dashboard endpoints."""

from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import Depends, Query, Request

from app.core.errors import DomainError


def period(
    request: Request,
    start: Annotated[date | None, Query(ge=date(2020, 1, 1))] = None,
    end: Annotated[date | None, Query(ge=date(2020, 1, 1))] = None,
    tz: str = Query("UTC", max_length=64),
    window: Literal["24h", "7d"] | None = None,
) -> dict:
    if window and (start is not None or end is not None):
        raise DomainError("Choose a rolling period or custom dates, not both.")
    if start and start > min(end or date.max, datetime.now(UTC).date() + timedelta(days=1)):
        raise DomainError("The From date must be before the To date, and not in the future.")
    try:
        zone = ZoneInfo(tz)
    except (KeyError, ValueError, OSError):
        zone = UTC
    from app.services.site_month import from_request

    scope = from_request(request)
    if scope:
        # An applied site month is authoritative across pages. Local date controls
        # may narrow it, but never silently escape it.
        start, end = max(start or scope.start, scope.start), min(end or scope.end, scope.end)
        if start > end:
            start, end = scope.start, scope.end
        zone = scope.zone
        if window and not scope.historical:
            rolling = min(timedelta(hours=24 if window == "24h" else 168), datetime.now(UTC) - scope.lower)
            return {"start": start, "end": end, "tz": zone, "window": rolling}
        window = None
    return {"start": start, "end": end, "tz": zone, "window": timedelta(hours=24 if window == "24h" else 168) if window else None}


Period = Annotated[dict, Depends(period)]
