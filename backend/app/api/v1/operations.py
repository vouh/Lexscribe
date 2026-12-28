"""Administrator operations: overview, order detail, margins, audit, exports, pricing rules and templates."""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app import audit
from app.core.errors import DomainError
from app.models.enums import DeliveryTier, TranscriptType
from app.payments.events import stripe_log
from app.rules.loader import load_spec
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import access, commercial_settings, finance, intake, notify, operations

router = APIRouter(prefix="/admin", tags=["operations"])
_FIRST_DAY = date(2020, 1, 1)


def _csv(text: str, name: str) -> Response:
    return Response(
        text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "private, no-store"},
    )


def _period(
    start: Annotated[date | None, Query(ge=_FIRST_DAY)] = None,
    end: Annotated[date | None, Query(ge=_FIRST_DAY)] = None,
    tz: str = Query("UTC", max_length=64),
    window: Literal["24h", "7d"] | None = None,
) -> dict:
    """The dates a figure covers: everything, whole local days, or the last 24 hours or 7 days."""
    if window and (start is not None or end is not None):
        raise DomainError("Choose a rolling period or custom dates, not both.")
    if start and start > min(end or date.max, datetime.now(UTC).date() + timedelta(days=1)):
        raise DomainError("The From date must be before the To date, and not in the future.")
    try:
        zone = ZoneInfo(tz)
    except (KeyError, ValueError, OSError):
        zone = UTC
    return {
        "start": start,
        "end": end,
        "tz": zone,
        "window": timedelta(hours=24 if window == "24h" else 168) if window else None,
    }


Period = Annotated[dict, Depends(_period)]


@router.get("/overview", dependencies=[require_permission("dashboard.view")])
def overview(admin: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return operations.for_staff(operations.overview(db, **period), access.permissions_for(db, admin))


@router.get("/finance", dependencies=[require_permission("finance.view")])
def finance_summary(_: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return finance.summary(db, **period)


@router.get("/stripe-events", dependencies=[require_permission("finance.view")])
def stripe_events(
    _: CurrentAdmin,
    db: DbSession,
    outcome: Literal["paid", "failed", "expired", "refunded", "problem"] | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict:
    return stripe_log(db, outcome=outcome, offset=offset, limit=limit)


@router.get("/orders/{order_id}", dependencies=[require_permission("orders.view")])
def order_detail(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    order = operations.order_detail(db, intake.owned_order(db, admin, order_id))
    return order if access.can(db, admin, *access.PRICES) else access.hide_order_prices(order)


@router.get("/margins", dependencies=[require_permission("finance.view")])
def margins(_: CurrentAdmin, db: DbSession) -> list[dict]:
    return operations.margins(db)


@router.get("/audit", dependencies=[require_permission("audit.view")])
def audit_log(
    _: CurrentAdmin,
    db: DbSession,
    q: str = Query(default="", max_length=200),
    since: datetime | None = None,
    until: datetime | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict:
    return operations.audit_search(db, q=q, since=since, until=until, offset=offset, limit=limit, plain=True)


@router.get("/audit.csv", dependencies=[require_permission("audit.view")])
def audit_csv(
    admin: CurrentAdmin,
    db: DbSession,
    q: str = Query(default="", max_length=200),
    since: datetime | None = None,
    until: datetime | None = None,
) -> Response:
    rows = operations.audit_search(db, q=q, since=since, until=until, limit=10_000)["items"]
    audit.record(db, actor_id=admin.id, action="audit.exported", entity_type="audit_log", entity_id="export",
                 meta={"rows": len(rows), "q": q})  # fmt: skip
    db.commit()
    return _csv(
        operations.to_csv(rows, ["created_at", "actor", "action", "entity_type", "entity_id", "details"]),
        "lexscribe-audit.csv",
    )


@router.get("/payroll", dependencies=[require_permission("finance.view")])
def payroll(_: CurrentAdmin, db: DbSession) -> list[dict]:
    return operations.payroll(db)


@router.get("/payroll.csv", dependencies=[require_permission("finance.view")])
def payroll_csv(admin: CurrentAdmin, db: DbSession) -> Response:
    rows = operations.payroll(db)
    audit.record(db, actor_id=admin.id, action="payroll.exported", entity_type="payroll_record", entity_id="export",
                 meta={"rows": len(rows)})  # fmt: skip
    db.commit()
    columns = ["reference", "worker", "role", "currency", "amount", "retained", "release_at", "status", "paid_at"]
    return _csv(operations.to_csv(rows, columns), "lexscribe-payroll.csv")


@router.get("/rules", dependencies=[require_permission("finance.view")])
def rules(_: CurrentAdmin) -> list[dict]:
    """The format rule specs that drive the editor, validator, exports and onboarding test."""
    return [load_spec(kind) for kind in TranscriptType]


class SurchargesIn(BaseModel):
    poor_audio: Decimal = Field(ge=0, le=100, decimal_places=2)
    extra_speaker: Decimal = Field(ge=0, le=100, decimal_places=2)
    heavy_accents: Decimal = Field(ge=0, le=100, decimal_places=2)
    true_verbatim: Decimal = Field(ge=0, le=100, decimal_places=2)
    timestamps: Decimal = Field(ge=0, le=100, decimal_places=2)


class TierMultipliersIn(BaseModel):
    standard: Decimal = Field(gt=0, le=20)
    expedited: Decimal = Field(gt=0, le=20)
    rush: Decimal = Field(gt=0, le=20)
    same_day: Decimal = Field(gt=0, le=20)


assert set(TierMultipliersIn.model_fields) == {t.value for t in DeliveryTier}


class QuoteRulesIn(BaseModel):
    tier_multipliers: TierMultipliersIn
    surcharges: SurchargesIn


@router.put("/commercial-settings/quote-rules", dependencies=[require_permission("finance.edit")])
def set_quote_rules(body: QuoteRulesIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return commercial_settings.set_quote_rules(db, admin=admin, rules=body.model_dump(mode="json"))


class NotificationTemplateIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    body: str = Field(min_length=1, max_length=1000)
    email: bool


@router.get("/notification-templates", dependencies=[require_permission("settings.view")])
def notification_templates(_: CurrentAdmin, db: DbSession) -> list[dict]:
    return notify.templates(db)


@router.put("/notification-templates/{kind}", dependencies=[require_permission("settings.edit")])
def save_notification_template(kind: str, body: NotificationTemplateIn, admin: CurrentAdmin, db: DbSession):
    return notify.save_template(db, admin, kind, body.model_dump())


@router.delete("/notification-templates/{kind}", dependencies=[require_permission("settings.edit")])
def restore_notification_template(kind: str, admin: CurrentAdmin, db: DbSession):
    return notify.save_template(db, admin, kind, None)
