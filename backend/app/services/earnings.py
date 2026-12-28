"""Read-only earnings for a worker. Amounts come from the management-only payroll engine, never computed here."""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import PayrollRecord, User, WalletTransaction
from app.models.enums import PayrollStatus, WalletTxType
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


def summary_for(records: list[PayrollRecord], currency: str, credits: dict | None = None) -> EarningsSummary:
    totals = {s: 0.0 for s in PayrollStatus}
    for r in records:
        amount = float(r.calculated_amount)
        credited = min(amount, float((credits or {}).get(r.id, 0))) if r.status != PayrollStatus.PAID else 0
        totals[PayrollStatus.PAID] += credited
        if r.status in (PayrollStatus.PAYABLE, PayrollStatus.HELD) and r.retained_amount:
            # The 5% retention is held until retention_release_at; the rest is already payable.
            totals[PayrollStatus.HELD] += float(r.retained_amount)
            totals[PayrollStatus.PAYABLE] += max(0, amount - float(r.retained_amount) - credited)
        else:
            totals[r.status] += amount - credited

    return EarningsSummary(
        currency=currency,
        pending=round(totals[PayrollStatus.PENDING] + totals[PayrollStatus.DISPUTED], 2),
        held=round(totals[PayrollStatus.HELD], 2),
        payable=round(totals[PayrollStatus.PAYABLE], 2),
        paid=round(totals[PayrollStatus.PAID], 2),
        this_month=this_month_total(records, datetime.now(UTC)),
    )


def payout_totals(db: Session, worker: User, records: list[PayrollRecord], currency: str) -> dict[str, float]:
    """Money actually sent to the worker, and approved money (held amounts included) not sent yet."""
    moved = dict(
        db.execute(
            select(WalletTransaction.tx_type, func.sum(WalletTransaction.amount))
            .where(WalletTransaction.worker_id == worker.id, WalletTransaction.currency == currency)
            .group_by(WalletTransaction.tx_type)
        ).all()
    )
    approved = sum(
        float(r.calculated_amount)
        for r in records
        if r.currency == currency and r.status in (PayrollStatus.PAYABLE, PayrollStatus.HELD, PayrollStatus.PAID)
    )
    paid_out = -float(moved.get(WalletTxType.PAYOUT, 0))  # payouts are stored as negative amounts
    pending = approved + float(moved.get(WalletTxType.ADJUSTMENT, 0)) - paid_out
    return {"total_paid_out": round(paid_out, 2) + 0.0, "pending_payout": round(max(0, pending), 2)}


def earnings_for(db: Session, worker: User) -> EarningsOut:
    records = records_for(db, worker)
    credits = dict(
        db.execute(
            select(WalletTransaction.payroll_record_id, WalletTransaction.amount).where(
                WalletTransaction.worker_id == worker.id,
                WalletTransaction.tx_type == WalletTxType.PAYROLL_CREDIT,
            )
        ).all()
    )
    moved_in = set(db.scalars(select(WalletTransaction.currency).where(WalletTransaction.worker_id == worker.id)))
    currencies = sorted({r.currency for r in records} | moved_in or {"USD"}, key=lambda c: (c != "USD", c))
    summaries = [
        summary_for([r for r in records if r.currency == currency], currency, credits).model_copy(
            update=payout_totals(db, worker, records, currency)
        )
        for currency in currencies
    ]
    return EarningsOut(
        summary=summaries[0],
        summaries=summaries,
        records=[
            EarningOut(
                id=r.id,
                currency=r.currency,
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
