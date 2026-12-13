"""Read-only earnings for a worker. Amounts come from the management-only payroll engine, never computed here."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import PayrollRecord, User
from app.models.enums import PayrollStatus
from app.repositories import reviews as reviews_repo
from app.schemas.worker import EarningOut, EarningsOut, EarningsSummary


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def this_month_total(records: list[PayrollRecord], now: datetime) -> float:
    start = month_start(now)
    return round(sum(float(r.calculated_amount) for r in records if _aware(r.created_at) >= start), 2)


def records_for(db: Session, worker: User) -> list[PayrollRecord]:
    return reviews_repo.payroll_for_worker(db, worker.id)


def earnings_for(db: Session, worker: User) -> EarningsOut:
    records = records_for(db, worker)
    totals = {s: 0.0 for s in PayrollStatus}
    for r in records:
        amount = float(r.calculated_amount)
        if r.status in (PayrollStatus.PAYABLE, PayrollStatus.HELD) and r.retained_amount:
            # The 5% retention is held until retention_release_at; the rest is already payable.
            totals[PayrollStatus.HELD] += float(r.retained_amount)
            totals[PayrollStatus.PAYABLE] += amount - float(r.retained_amount)
        else:
            totals[r.status] += amount

    return EarningsOut(
        summary=EarningsSummary(
            pending=round(totals[PayrollStatus.PENDING] + totals[PayrollStatus.DISPUTED], 2),
            held=round(totals[PayrollStatus.HELD], 2),
            payable=round(totals[PayrollStatus.PAYABLE], 2),
            paid=round(totals[PayrollStatus.PAID], 2),
            this_month=this_month_total(records, datetime.now(UTC)),
        ),
        records=[
            EarningOut(
                id=r.id,
                order_reference=r.order.reference,
                role=r.role,
                calculated_amount=float(r.calculated_amount),
                retained_amount=float(r.retained_amount or 0),
                retention_release_at=r.retention_release_at,
                status=r.status,
                paid_at=r.paid_at,
                created_at=r.created_at,
            )
            for r in records
        ],
    )
