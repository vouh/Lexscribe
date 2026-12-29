"""Worker wallets — credit from payable payroll_records (WAP push adapted)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import DomainError, NotFound
from app.models import PayrollRecord, User, Wallet, WalletTransaction, WorkerProfile
from app.models.enums import WORKER_ROLES, PayrollStatus, UserStatus, WalletTxType
from app.services import pay_engine


def get_or_create_wallet(db: Session, worker_id: uuid.UUID, currency: str = "USD") -> Wallet:
    w = db.scalar(select(Wallet).where(Wallet.worker_id == worker_id).with_for_update().execution_options(populate_existing=True))
    if w:
        return w
    profile = db.get(WorkerProfile, worker_id)
    cur = (profile.payout_currency if profile and profile.payout_currency else currency).upper()
    w = Wallet(worker_id=worker_id, balance=Decimal("0.00"), currency=cur)
    db.add(w)
    db.flush()
    return w


def wallet_out(w: Wallet) -> dict:
    return {
        "id": str(w.id),
        "worker_id": str(w.worker_id),
        "balance": float(w.balance),
        "currency": w.currency,
        "updated_at": w.updated_at.isoformat() if w.updated_at else None,
    }


def list_transactions(db: Session, worker_id: uuid.UUID, *, limit: int = 200) -> list[dict]:
    rows = db.scalars(
        select(WalletTransaction)
        .where(WalletTransaction.worker_id == worker_id)
        .order_by(WalletTransaction.created_at.desc())
        .limit(limit)
    ).all()
    out = []
    for t in rows:
        ref = None
        if t.payroll_record_id:
            pr = db.get(PayrollRecord, t.payroll_record_id)
            if pr and pr.order:
                ref = pr.order.reference
        out.append(
            {
                "id": str(t.id),
                "tx_type": t.tx_type.value,
                "amount": float(t.amount),
                "currency": t.currency,
                "note": t.note,
                "payroll_record_id": str(t.payroll_record_id) if t.payroll_record_id else None,
                "order_reference": ref,
                "created_at": t.created_at.isoformat() if t.created_at else None,
            }
        )
    return out


def me(db: Session, worker: User) -> dict:
    profile = db.get(WorkerProfile, worker.id)
    currency = (profile.payout_currency if profile else None) or "USD"
    w = get_or_create_wallet(db, worker.id, currency)
    db.commit()
    return {**wallet_out(w), "transactions": list_transactions(db, worker.id)}


def list_all(db: Session) -> list[dict]:
    # Anyone with money on their balance is listed, even when suspended, so they can still be paid.
    unsettled = select(Wallet.worker_id).where(Wallet.balance != 0)
    workers = db.scalars(
        select(User)
        .where(or_(and_(User.role.in_(WORKER_ROLES), User.status == UserStatus.ACTIVE), User.id.in_(unsettled)))
        .order_by(User.full_name)
    ).all()
    out = []
    for u in workers:
        profile = db.get(WorkerProfile, u.id)
        cur = (profile.payout_currency if profile else None) or "USD"
        w = get_or_create_wallet(db, u.id, cur)
        out.append(
            {
                **wallet_out(w),
                "worker_name": u.full_name,
                "worker_email": u.email,
            }
        )
    db.commit()
    return out


def adjust(
    db: Session,
    *,
    admin: User,
    worker_id: uuid.UUID,
    amount: Decimal,
    note: str | None = None,
    tx_type: WalletTxType = WalletTxType.ADJUSTMENT,
    commit: bool = True,
) -> dict:
    if amount == 0:
        raise DomainError("Amount must be non-zero")
    w = get_or_create_wallet(db, worker_id)
    w.balance = Decimal(w.balance) + amount
    w.updated_at = datetime.now(UTC)
    tx = WalletTransaction(
        wallet_id=w.id,
        worker_id=worker_id,
        tx_type=tx_type,
        amount=amount,
        currency=w.currency,
        note=note,
        created_by=admin.id,
    )
    db.add(tx)
    from app import audit
    audit.record(db, actor_id=admin.id, action=f"wallet.{tx_type.value}", entity_type="wallet", entity_id=w.id,
                 meta={"worker_id": str(worker_id), "amount": str(amount), "currency": w.currency, "note": note})
    db.commit() if commit else db.flush()
    db.refresh(w)
    return {**wallet_out(w), "transaction_id": str(tx.id)}


def credit_payroll_record(db: Session, *, admin: User | None, record_id: uuid.UUID, commit: bool = True,
                          approved_rate: Decimal | None = None, cap_amount: Decimal | None = None) -> dict:
    """Push one payable payroll_record into the worker wallet (idempotent)."""
    r = db.scalar(
        select(PayrollRecord).where(PayrollRecord.id == record_id).options(selectinload(PayrollRecord.order))
        .with_for_update().execution_options(populate_existing=True)
    )  # fmt: skip
    if not r:
        raise NotFound("Payroll record not found")
    if r.status == PayrollStatus.PAID:
        return {"ok": True, "already_credited": True}
    if r.status not in (PayrollStatus.PAYABLE, PayrollStatus.HELD):
        raise DomainError(f"Record status {r.status} is not payable")

    existing = db.scalar(
        select(WalletTransaction).where(
            WalletTransaction.worker_id == r.worker_id,
            WalletTransaction.payroll_record_id == r.id,
            WalletTransaction.tx_type == WalletTxType.PAYROLL_CREDIT,
        )
    )
    job = pay_engine.split(r, (existing.source_amount if existing.source_amount is not None else existing.amount) if existing else 0)
    amount = min(job.ready, cap_amount) if cap_amount is not None else job.ready
    if amount <= 0:
        if existing or job.held:
            return {"ok": True, "already_credited": True, "transaction_id": str(existing.id) if existing else None}
        raise DomainError("Nothing to credit")

    w = get_or_create_wallet(db, r.worker_id)
    converted = w.currency != r.currency
    if converted and (approved_rate is None or approved_rate <= 0):
        raise DomainError("Payroll and wallet currencies differ. An approved conversion is required.")
    credit = pay_engine.money(amount * approved_rate) if converted else amount
    w.balance = Decimal(w.balance) + credit
    w.updated_at = datetime.now(UTC)
    order_ref = r.order.reference if r.order else str(r.order_id)
    tx = WalletTransaction(
        wallet_id=w.id,
        worker_id=r.worker_id,
        tx_type=WalletTxType.PAYROLL_CREDIT,
        amount=credit,
        currency=w.currency,
        source_amount=amount if converted else None,
        source_currency=r.currency if converted else None,
        payroll_record_id=r.id,
        note=f"Payroll credit for order {order_ref}",
        created_by=admin.id if admin else None,
    )
    if existing:
        if existing.currency != w.currency or (existing.source_currency and existing.source_currency != r.currency):
            raise DomainError("The earlier conversion uses a different currency. Resolve it before crediting.")
        existing.amount = Decimal(str(existing.amount)) + credit
        if converted:
            existing.source_amount = Decimal(str(existing.source_amount or 0)) + amount
            existing.source_currency = r.currency
        existing.note = f"Payroll including released retention for order {order_ref}"
    else:
        db.add(tx)
    from app import audit
    audit.record(db, actor_id=admin.id if admin else None, action="payroll.wallet_credited",
                 entity_type="payroll_record", entity_id=r.id, meta={"amount": str(amount), "currency": r.currency, "credited": str(credit), "wallet_currency": w.currency, "rate": str(approved_rate) if converted else None})
    if not job.held and amount >= job.ready:  # Everything agreed for this job is now on the balance.
        r.status, r.retained_amount, r.paid_at = PayrollStatus.PAID, Decimal(0), datetime.now(UTC)
    db.commit() if commit else db.flush()
    return {"ok": True, "already_credited": False, "amount": float(amount), "wallet": wallet_out(w)}


def release_retention(db: Session, admin: User) -> dict:
    now = datetime.now(UTC)
    rows = list(db.scalars(select(PayrollRecord).where(PayrollRecord.status == PayrollStatus.HELD,
        PayrollRecord.retention_release_at <= now).with_for_update()))
    from app import audit
    for r in rows:
        r.retained_amount = Decimal(0)
        r.status = PayrollStatus.PAYABLE
        audit.record(db, actor_id=admin.id, action="payroll.retention_released", entity_type="payroll_record", entity_id=r.id)
    db.commit()
    return {"released": len(rows)}


def push_payable(db: Session, *, admin: User, worker_ids: list[uuid.UUID] | None = None) -> dict:
    """Add everything that can be paid now to balances: approved pay less any part still held, and holds that have ended."""
    q = select(PayrollRecord).where(PayrollRecord.status.in_([PayrollStatus.PAYABLE, PayrollStatus.HELD]))
    if worker_ids is not None:  # An empty list means nobody, not everybody.
        q = q.where(PayrollRecord.worker_id.in_(worker_ids))
    added = pay_engine.credits(db)
    ready = [r.id for r in db.scalars(q) if pay_engine.split(r, added.get(r.id, 0)).ready > 0]
    credited = 0
    skipped = 0
    errors: list[str] = []
    for record_id in ready:
        try:
            result = credit_payroll_record(db, admin=admin, record_id=record_id)
            if result.get("already_credited"):
                skipped += 1
            else:
                credited += 1
        except DomainError as e:
            errors.append(f"{record_id}: {e.message}")
    return {"credited": credited, "skipped": skipped, "errors": errors}


def record_payout(
    db: Session, *, admin: User, worker_id: uuid.UUID, amount: Decimal, note: str | None = None, commit: bool = True
) -> dict:
    """Debit wallet when cash/mobile-money payout is sent."""
    if amount <= 0:
        raise DomainError("Payout amount must be positive")
    w = get_or_create_wallet(db, worker_id)
    if Decimal(w.balance) < amount:
        raise DomainError("Insufficient wallet balance")
    return adjust(db, admin=admin, worker_id=worker_id, amount=-amount, note=note or "Payout", tx_type=WalletTxType.PAYOUT, commit=commit)
