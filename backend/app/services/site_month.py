"""A request-local calendar-month scope. Authentication always uses live account records.

This is a dated-record view, not an invented reconstruction of overwritten values.
The selected month never changes the server clock or another person's session.
"""

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import Request
from sqlalchemy import and_, event, or_
from sqlalchemy.orm import Session, with_loader_criteria

from app.core.errors import Conflict, DomainError


@dataclass(frozen=True)
class MonthScope:
    key: str
    start: date
    end: date
    lower: datetime
    upper: datetime
    historical: bool
    zone: object


def month_scope(key: str, timezone: str = "UTC", *, now: datetime | None = None) -> MonthScope:
    if not re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", key):
        raise DomainError("Choose a valid calendar month.")
    try:
        zone = ZoneInfo(timezone)
    except (KeyError, ValueError):
        raise DomainError("Choose a valid calendar time zone.") from None
    today = (now or datetime.now(UTC)).astimezone(zone).date()
    start = date.fromisoformat(f"{key}-01")
    if start < date(2020, 1, 1) or start > today.replace(day=1):
        raise DomainError("Choose the current month or an earlier month.")
    after = (start + timedelta(days=32)).replace(day=1)
    return MonthScope(key, start, after - timedelta(days=1),
                      datetime.combine(start, time.min, zone).astimezone(UTC),
                      datetime.combine(after, time.min, zone).astimezone(UTC),
                      start < today.replace(day=1), zone)


def from_request(request: Request) -> MonthScope | None:
    # Calendar browsing is deliberately independent of the applied site selection.
    path = request.url.path
    if not path.startswith("/api/v1/") or path.startswith("/api/v1/public/") or path.endswith(("/finance/calendar", "/working-months")):
        return None
    key = request.headers.get("X-Working-Month")
    return month_scope(key, request.headers.get("X-Working-Timezone", "UTC")) if key else None


# Stable configuration and identity are not monthly transactions. They must remain
# available to enforce today's permissions and to resolve names on older records.
LIVE_TABLES = {
    "users", "worker_profiles", "permissions", "access_roles", "access_role_permissions",
    "user_access_roles", "operational_settings", "working_months",
    "wallets", "email_outbox",
    "processing_terms", "certificate_wordings", "certifier_credentials", "legal_holds",
    "retention_rules", "retention_runs", "audit_archives", "audit_archive_items",
}


def monthly_tables(path: str) -> set[str]:
    if any(part in path for part in ("/analytics", "/finance", "/margins", "/overview")):
        return {"assignments"} if path.startswith("/api/v1/worker/") else set()
    if "/orders" in path:
        return {"orders"} if path.rstrip("/").endswith("/orders") else set()
    if any(part in path for part in ("/tasks", "/assignments", "/history", "/work-history", "/qa")):
        return {"assignments"}
    if "/notification" in path:
        return {"notifications"}
    if "/support" in path:
        return {"support_messages"}
    if "/invoice" in path:
        return {"quotes"}
    if "/contact" in path:
        return {"contact_messages"}
    if "/audit" in path:
        return {"audit_log"}
    if "/assessment" in path:
        return {"mcq_results"}
    return set()


@event.listens_for(Session, "do_orm_execute")
def scope_reads(state):
    scope = state.session.info.get("site_month")
    if not scope or not state.is_select or state.is_relationship_load or state.is_column_load or state.execution_options.get("unscoped_month"):
        return
    from app.models import Base

    monthly = state.session.info.get("monthly_tables", set())
    statement = state.statement
    for mapper in Base.registry.mappers:
        model, table = mapper.class_, mapper.local_table
        identity_list = state.session.info.get("identity_list") and table.name in {"users", "worker_profiles"}
        if (table.name in LIVE_TABLES and not identity_list) or "created_at" not in table.c:
            continue
        # Related parents may precede this month; don't drop an old order simply
        # because it has a new invoice or payment in the selected month.
        clause = model.created_at < scope.upper
        if table.name in monthly and not state.is_relationship_load:
            dates = [model.created_at]
            if table.name in {"orders", "assignments"}:
                dates += [getattr(model, name) for name in ("updated_at", "accepted_at", "submitted_at", "completed_at") if name in table.c]
            clause &= or_(*(and_(column >= scope.lower, column < scope.upper) for column in dates))
        statement = statement.options(with_loader_criteria(model, clause, include_aliases=True))
    state.statement = statement


def configure(db: Session, request: Request) -> None:
    scope = from_request(request)
    if scope is None:
        return
    if scope.historical and request.method not in {"GET", "HEAD", "OPTIONS"}:
        raise Conflict("This month is read-only. Return to the current month to make changes.", code="HISTORICAL_MONTH_READ_ONLY")
    db.info["site_month"] = scope
    db.info["monthly_tables"] = monthly_tables(request.url.path)
    db.info["identity_list"] = request.url.path.rstrip("/") in {"/api/v1/admin/workers", "/api/v1/admin/clients", "/api/v1/admin/users", "/api/v1/admin/leaderboard", "/api/v1/admin/worker-reviews"}

