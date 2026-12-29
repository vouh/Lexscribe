"""Working months are calendar months, generated from stored timestamps."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select, union_all

from app.models import Base


@dataclass(frozen=True)
class CalendarMonth:
    id: str
    name: str
    start_date: date
    end_date: date


def calendar_month(first: date) -> CalendarMonth:
    first = first.replace(day=1)
    after = (first + timedelta(days=32)).replace(day=1)
    return CalendarMonth(first.strftime("%Y-%m"), first.strftime("%B %Y"), first, after - timedelta(days=1))


def out(month: CalendarMonth) -> dict:
    return {"id": month.id, "name": month.name, "start": month.start_date.isoformat(), "end": month.end_date.isoformat()}


def all_months(db) -> list[CalendarMonth]:
    tables = [t for t in Base.metadata.tables.values() if "created_at" in t.c and t.name != "working_months"]
    dates = union_all(*(select(func.min(t.c.created_at).label("moment")) for t in tables)).subquery()
    oldest = db.scalar(select(func.min(dates.c.moment)).execution_options(unscoped_month=True))
    today = datetime.now(UTC).date().replace(day=1)
    first = max(date(2020, 1, 1), oldest.date().replace(day=1)) if oldest else today
    months, at = [], first
    while at <= today:
        item = calendar_month(at)
        months.append(item)
        at = item.end_date + timedelta(days=1)
    return list(reversed(months))
