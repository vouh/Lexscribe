"""Payment tier catalog + rate table sync (WAP port, workers only)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, DomainError, NotFound
from app.models import PaymentTier, RateTableEntry, User, WorkerProfile
from app.models.enums import PaymentTierUnit


def list_tiers(db: Session, *, active_only: bool = False) -> list[dict]:
    q = select(PaymentTier).order_by(PaymentTier.name)
    if active_only:
        q = q.where(PaymentTier.is_active.is_(True))
    return [_tier_out(t) for t in db.scalars(q).all()]


def _tier_out(t: PaymentTier) -> dict:
    return {
        "id": str(t.id),
        "name": t.name,
        "currency": t.currency,
        "rate": float(t.rate),
        "unit": t.unit.value,
        "is_active": t.is_active,
        "description": t.description,
        "applies_to": t.applies_to,
    }


def create_tier(
    db: Session,
    *,
    admin: User,
    name: str,
    currency: str,
    rate: Decimal,
    unit: PaymentTierUnit,
    description: str | None = None,
) -> dict:
    name = name.strip()
    if not name:
        raise DomainError("Tier name is required")
    if db.scalar(select(PaymentTier).where(PaymentTier.name == name)):
        raise Conflict("A tier with that name already exists")
    t = PaymentTier(
        name=name,
        currency=currency.upper(),
        rate=rate,
        unit=unit,
        is_active=True,
        description=description,
        applies_to="workers",
    )
    db.add(t)
    db.flush()
    _sync_rate_table(db, t, admin_id=admin.id)
    db.commit()
    db.refresh(t)
    return _tier_out(t)


def update_tier(
    db: Session,
    tier_id: uuid.UUID,
    *,
    admin: User,
    name: str | None = None,
    currency: str | None = None,
    rate: Decimal | None = None,
    unit: PaymentTierUnit | None = None,
    is_active: bool | None = None,
    description: str | None = None,
) -> dict:
    t = db.get(PaymentTier, tier_id)
    if not t:
        raise NotFound("Tier not found")
    old_name = t.name
    if name is not None and name.strip() and name.strip() != t.name:
        if db.scalar(select(PaymentTier).where(PaymentTier.name == name.strip())):
            raise Conflict("A tier with that name already exists")
        t.name = name.strip()
        # Rename on assigned worker profiles
        for p in db.scalars(select(WorkerProfile).where(WorkerProfile.pay_tier == old_name)).all():
            p.pay_tier = t.name
    if currency is not None:
        t.currency = currency.upper()
    if rate is not None:
        t.rate = rate
    if unit is not None:
        t.unit = unit
    if is_active is not None:
        t.is_active = is_active
    if description is not None:
        t.description = description
    _sync_rate_table(db, t, admin_id=admin.id)
    db.commit()
    db.refresh(t)
    return _tier_out(t)


def _sync_rate_table(db: Session, t: PaymentTier, *, admin_id: uuid.UUID) -> None:
    now = datetime.now(UTC)
    open_row = db.scalar(
        select(RateTableEntry).where(
            RateTableEntry.pay_tier == t.name,
            RateTableEntry.worker_id.is_(None),
            RateTableEntry.effective_to.is_(None),
        )
    )
    if open_row:
        open_row.effective_to = now
    db.add(
        RateTableEntry(
            worker_id=None,
            pay_tier=t.name,
            rate_type=t.unit.value,
            amount=t.rate,
            currency=t.currency,
            effective_from=now,
            change_reason="tier sync",
            approved_by=admin_id,
        )
    )


def assign_workers(db: Session, tier_id: uuid.UUID, worker_ids: list[uuid.UUID]) -> dict:
    t = db.get(PaymentTier, tier_id)
    if not t or not t.is_active:
        raise NotFound("Active tier not found")
    updated = 0
    for wid in worker_ids:
        p = db.get(WorkerProfile, wid)
        if p is None:
            continue
        p.pay_tier = t.name
        p.payout_currency = t.currency
        updated += 1
    db.commit()
    return {"assigned": updated, "pay_tier": t.name}


def unassign_workers(db: Session, worker_ids: list[uuid.UUID]) -> dict:
    updated = 0
    for wid in worker_ids:
        p = db.get(WorkerProfile, wid)
        if p is None:
            continue
        p.pay_tier = "unassigned"
        updated += 1
    db.commit()
    return {"unassigned": updated}


def rate_for_worker(db: Session, worker_id: uuid.UUID) -> dict | None:
    """Resolve active rate: worker-specific row first, else pay_tier catalog row."""
    now = datetime.now(UTC)
    specific = db.scalar(
        select(RateTableEntry)
        .where(
            RateTableEntry.worker_id == worker_id,
            RateTableEntry.effective_from <= now,
            or_(RateTableEntry.effective_to.is_(None), RateTableEntry.effective_to > now),
        )
        .order_by(RateTableEntry.effective_from.desc())
    )
    if specific:
        return {
            "amount": float(specific.amount),
            "currency": specific.currency,
            "rate_type": specific.rate_type,
            "source": "worker",
        }
    profile = db.get(WorkerProfile, worker_id)
    if not profile or profile.pay_tier == "unassigned":
        return None
    tier_row = db.scalar(
        select(RateTableEntry)
        .where(
            RateTableEntry.pay_tier == profile.pay_tier,
            RateTableEntry.worker_id.is_(None),
            RateTableEntry.effective_from <= now,
            or_(RateTableEntry.effective_to.is_(None), RateTableEntry.effective_to > now),
        )
        .order_by(RateTableEntry.effective_from.desc())
    )
    if not tier_row:
        return None
    return {
        "amount": float(tier_row.amount),
        "currency": tier_row.currency,
        "rate_type": tier_row.rate_type,
        "source": "tier",
        "pay_tier": profile.pay_tier,
    }
