"""Read-only earnings for a worker. Amounts come from the management-only payroll engine, never computed here."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PayrollRecord, User, WalletTransaction
from app.repositories import reviews as reviews_repo
from app.schemas.worker import EarningOut, EarningsOut, EarningsSummary
from app.services import pay_engine
from app.services.intake import money


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def this_month_total(records: list[PayrollRecord], now: datetime) -> float:
    start = month_start(now)
    return float(sum((money(r.calculated_amount) for r in records if _aware(r.created_at) >= start), pay_engine.ZERO))


def records_for(db: Session, worker: User) -> list[PayrollRecord]:
    return reviews_repo.payroll_for_worker(db, worker.id)


def summary_for(records: list[PayrollRecord], currency: str, credits: dict | None = None, now: datetime | None = None) -> EarningsSummary:
    now = now or datetime.now(UTC)
    jobs = [pay_engine.split(r, (credits or {}).get(r.id, 0), now) for r in records]

    def total(*parts: str) -> float:
        return float(sum((getattr(job, part) for job in jobs for part in parts), pay_engine.ZERO))

    return EarningsSummary(
        currency=currency,
        pending=total("pending", "disputed"),
        held=total("held"),
        payable=total("ready"),
        paid=total("on_balance"),
        this_month=this_month_total(records, now),
    )


def earnings_for(db: Session, worker: User) -> EarningsOut:
    records = records_for(db, worker)
    credits = pay_engine.credits(db, worker.id)
    accounts = pay_engine.accounts(db, worker.id)
    scope = db.info.get("site_month")
    now = scope.upper - timedelta(microseconds=1) if scope and scope.historical else datetime.now(UTC)

    def sent_and_waiting(currency: str) -> dict[str, float]:
        """Money actually sent to the worker, and approved money (held amounts included) not sent yet."""
        account = accounts.get((worker.id, currency), pay_engine.Account())
        return {"total_paid_out": float(account.paid), "pending_payout": float(max(pay_engine.ZERO, account.owed))}

    moved_in = set(db.scalars(select(WalletTransaction.currency).where(WalletTransaction.worker_id == worker.id)))
    currencies = sorted({r.currency for r in records} | moved_in or {"USD"}, key=lambda c: (c != "USD", c))
    summaries = [
        summary_for([r for r in records if r.currency == currency], currency, credits, now).model_copy(
            update=sent_and_waiting(currency)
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
