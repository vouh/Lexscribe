"""Working months, the finance calendar and the analytics pages."""

from fastapi import APIRouter, Query

from app.api.periods import Period
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import access, analytics, calendar_activity, wording, working_months

router = APIRouter(prefix="/admin", tags=["analytics"])


@router.get("/working-months", dependencies=[require_permission("finance.view", "dashboard.view")])
def list_working_months(_: CurrentAdmin, db: DbSession) -> list[dict]:
    return [working_months.out(m) for m in working_months.all_months(db)]


@router.get("/finance/calendar", dependencies=[require_permission("finance.view")])
def finance_calendar(admin: CurrentAdmin, db: DbSession, period: Period, month: str | None = Query(None, pattern=r"^20\d{2}-(0[1-9]|1[0-2])$")) -> dict:
    return calendar_activity.read(db, month, period["tz"], access.permissions_for(db, admin))


@router.get("/finance/analytics", dependencies=[require_permission("finance.view")])
def finance_analytics(_: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return analytics.analyse(db, area="finance", **period)[0]


@router.get("/finance/analytics/wording", dependencies=[require_permission("finance.view")])
def finance_wording(_: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return _reworded(analytics.analyse(db, area="finance", **period)[1])


def _everything(admin, db, period):
    allowed = access.permissions_for(db, admin)
    return analytics.analyse(db, area="all", money="finance.view" in allowed, workers="workers.view" in allowed, **period)


@router.get("/analytics", dependencies=[require_permission("dashboard.view")])
def all_analytics(admin: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return _everything(admin, db, period)[0]


@router.get("/analytics/wording", dependencies=[require_permission("dashboard.view")])
def all_wording(admin: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return _reworded(_everything(admin, db, period)[1])


def _reworded(findings) -> dict:
    # Short "good to know" notes are already plain, and rewording them can break the grammar.
    better = wording.improve({f.id: f.text for f in findings if f.tone != "info"})
    return {"available": wording.available(), "texts": {f.id: f.out(better[f.id])["text"] for f in findings if f.id in better}}
