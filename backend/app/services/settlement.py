"""Frozen monthly settlement, dual approval and atomic, retry-safe accounting."""

import csv
import io
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import PayrollRecord, SettlementBatch, SettlementLine, User, Wallet, WorkerProfile
from app.models.enums import UserRole
from app.services import pay_engine, wallets
from app.services.intake import money
from app.services.site_month import month_scope


def batch(db, identity, lock=False):
    row = db.scalar(select(SettlementBatch).where(SettlementBatch.id == identity).with_for_update().execution_options(populate_existing=True)) if lock else db.get(SettlementBatch, identity)
    if row is None:
        raise NotFound("Settlement not found")
    return row


def output(db, row, worker_id=None):
    query = select(SettlementLine).where(SettlementLine.batch_id == row.id)
    if worker_id:
        query = query.where(SettlementLine.worker_id == worker_id)
    names = dict(db.execute(select(User.id, User.full_name)).all())
    lines = []
    for line in db.scalars(query.order_by(SettlementLine.worker_id, SettlementLine.currency)):
        lines.append({"id": str(line.id), "worker_id": str(line.worker_id), "expert": names.get(line.worker_id, "Removed account"),
                      **{key: str(getattr(line, key)) if getattr(line, key) is not None else None for key in
                         ("currency", "payout_currency", "ready", "balance", "held", "disputed", "adjustments", "original_amount", "rate", "rate_source", "fee", "payout_amount")},
                      "payout_id": str(line.payout_id) if line.payout_id else None})
    return {"id": str(row.id), "month": row.month, "status": row.status, "closed_by": str(row.closed_by) if row.closed_by else None,
            "approved_by": str(row.approved_by) if row.approved_by else None, "paid_at": row.paid_at, "transfer_reference": row.transfer_reference, "lines": lines}


def create(db, admin, month):
    month_scope(month)
    old = db.scalar(select(SettlementBatch).where(SettlementBatch.month == month))
    if old:
        return output(db, old)
    row = SettlementBatch(month=month)
    db.add(row)
    db.flush()
    audit.record(db, actor_id=admin.id, action="settlement.created", entity_type="settlement_batch", entity_id=row.id, meta={"month": month})
    db.commit()
    return output(db, row)


def close(db, admin, identity):
    row = batch(db, identity, True)
    if row.status != "draft":
        return output(db, row)
    scope = month_scope(row.month)
    if scope.end >= date.today():
        raise Conflict("The calendar month must end before it can be closed.")
    previous = db.info.get("site_month")
    db.info["site_month"] = scope
    try:
        accounts, credits = pay_engine.accounts(db), pay_engine.credits(db)
        records = list(db.scalars(select(PayrollRecord)))
        for (owner, currency), account in accounts.items():
            if not any((account.ready, account.balance, account.held, account.disputed)):
                continue
            wallet = db.scalar(select(Wallet).where(Wallet.worker_id == owner))
            profile = db.get(WorkerProfile, owner)
            target = wallet.currency if wallet else profile.payout_currency if profile else currency
            allocations = []
            for record in records:
                if record.worker_id == owner and record.currency == currency:
                    ready = pay_engine.split(record, credits.get(record.id, 0), scope.upper - timedelta(microseconds=1)).ready
                    if ready > 0:
                        allocations.append({"record_id": str(record.id), "amount": str(ready), "credited": str(credits.get(record.id, 0))})
            amount = max(Decimal(0), money(account.ready + account.balance))
            db.add(SettlementLine(batch_id=row.id, worker_id=owner, currency=currency, payout_currency=target or "USD",
                                  ready=account.ready, balance=account.balance, held=account.held, disputed=account.disputed,
                                  adjustments=account.corrections, original_amount=amount, rate=1 if currency == target else None,
                                  rate_source="Same currency" if currency == target else None, fee=0,
                                  payout_amount=amount if currency == target else None, allocations=allocations))
    finally:
        if previous is None:
            db.info.pop("site_month", None)
        else:
            db.info["site_month"] = previous
    row.status, row.closed_by, row.closed_at = "closed", admin.id, datetime.now(UTC)
    audit.record(db, actor_id=admin.id, action="settlement.closed", entity_type="settlement_batch", entity_id=row.id, meta={"month": row.month})
    db.commit()
    return output(db, row)


def set_rates(db, admin, identity, rates):
    row = batch(db, identity, True)
    if row.status != "closed":
        raise Conflict("Exchange rates can only change before approval.")
    lines = list(db.scalars(select(SettlementLine).where(SettlementLine.batch_id == row.id)))
    for rate in rates:
        if rate.rate <= 0 or rate.fee < 0:
            raise DomainError("Use a positive exchange rate and a non-negative fee.")
        matching = [line for line in lines if line.currency == rate.currency and line.payout_currency == rate.payout_currency]
        if not matching:
            raise DomainError("This settlement has no lines with those currencies.")
        for line in matching:
            if line.currency == line.payout_currency and rate.rate != 1:
                raise DomainError("The rate for the same currency must be 1.")
            gross = money(line.original_amount * rate.rate)
            if rate.fee > gross or (gross > 0 and rate.fee == gross):
                raise DomainError("The remittance fee must be less than the payout.")
            line.rate, line.rate_source, line.fee = rate.rate, rate.source, rate.fee
            line.payout_amount = max(Decimal(0), gross - rate.fee)
    row.rates = [rate.model_dump(mode="json") for rate in rates]
    audit.record(db, actor_id=admin.id, action="settlement.rates_set", entity_type="settlement_batch", entity_id=row.id, meta={"rates": row.rates})
    db.commit()
    return output(db, row)


def approve(db, admin, identity):
    row = batch(db, identity, True)
    if row.status in {"approved", "paid"}:
        return output(db, row)
    if row.status != "closed":
        raise Conflict("Close the settlement before approving it.")
    if row.closed_by == admin.id and admin.role != UserRole.SUPER_ADMIN:
        raise Forbidden("Another administrator must approve the settlement you closed.")
    lines = list(db.scalars(select(SettlementLine).where(SettlementLine.batch_id == row.id)))
    if any(line.original_amount > 0 and (line.rate is None or line.payout_amount is None or not line.rate_source) for line in lines):
        raise Conflict("Enter and review the exchange rate and source for every payout currency.")
    row.status, row.approved_by, row.approved_at = "approved", admin.id, datetime.now(UTC)
    audit.record(db, actor_id=admin.id, action="settlement.approved", entity_type="settlement_batch", entity_id=row.id, meta={"month": row.month})
    db.commit()
    return output(db, row)


def pay(db, admin, identity, reference):
    row = batch(db, identity, True)
    if row.status == "paid":
        return output(db, row)
    if row.status != "approved":
        raise Conflict("An approved settlement is required before recording payouts.")
    lines = list(db.scalars(select(SettlementLine).where(SettlementLine.batch_id == row.id).order_by(SettlementLine.worker_id, SettlementLine.currency)))
    grouped = defaultdict(list)
    for line in lines:
        grouped[line.worker_id].append(line)
    # All calls below flush but never commit. One failure rolls the whole batch back.
    with db.begin_nested():
        for owner, portions in grouped.items():
            wallet = wallets.get_or_create_wallet(db, owner)
            if any(line.payout_currency != wallet.currency for line in portions):
                raise Conflict("An expert's wallet currency changed. Resolve the settlement before paying.")
            expected_balance = sum((line.balance for line in portions if line.currency == wallet.currency), Decimal(0))
            if money(wallet.balance) != money(expected_balance):
                raise Conflict("An expert's balance changed after closing. Review it before recording this batch.")
            added = pay_engine.credits(db, owner)
            for line in portions:
                for allocation in line.allocations:
                    record_id, amount = uuid.UUID(allocation["record_id"]), Decimal(allocation["amount"])
                    record = db.scalar(select(PayrollRecord).where(PayrollRecord.id == record_id).with_for_update().execution_options(populate_existing=True))
                    if record is None or Decimal(str(added.get(record_id, 0))) != Decimal(allocation["credited"]) or pay_engine.split(record, added.get(record_id, 0)).ready < amount:
                        raise Conflict("Job pay changed after closing. This batch has not been paid.")
                    wallets.credit_payroll_record(db, admin=admin, record_id=record_id, commit=False, approved_rate=line.rate, cap_amount=amount)
            fee = sum((line.fee for line in portions), Decimal(0))
            amount = sum((line.payout_amount or Decimal(0) for line in portions), Decimal(0))
            if fee:
                wallets.adjust(db, admin=admin, worker_id=owner, amount=-fee, note=f"Settlement {row.month} remittance fee", commit=False)
            if amount:
                paid = wallets.record_payout(db, admin=admin, worker_id=owner, amount=amount, note=f"Settlement {row.month}: {reference}", commit=False)
                for line in portions:
                    line.payout_id = uuid.UUID(paid["transaction_id"])
        row.status, row.paid_by, row.paid_at, row.transfer_reference = "paid", admin.id, datetime.now(UTC), reference
        audit.record(db, actor_id=admin.id, action="settlement.paid", entity_type="settlement_batch", entity_id=row.id, meta={"month": row.month, "transfer_reference": reference})
    db.commit()
    return output(db, row)


def export(db, identity):
    row = batch(db, identity)
    if row.status not in {"approved", "paid"}:
        raise Conflict("Approve the settlement before exporting transfer instructions.")
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(["Month", "Expert", "Payout currency", "Payout", "Original amounts", "Rates and fees"])
    grouped = defaultdict(list)
    for line in output(db, row)["lines"]:
        grouped[line["worker_id"]].append(line)
    for portions in grouped.values():
        writer.writerow([row.month, "'" + portions[0]["expert"], portions[0]["payout_currency"],
                         str(sum((Decimal(line["payout_amount"] or 0) for line in portions), Decimal(0))),
                         "'" + "; ".join(f"{line['currency']} {line['original_amount']}" for line in portions),
                         "'" + "; ".join(f"{line['currency']}: {line['rate']} ({line['rate_source']}), fee {line['fee']}" for line in portions)])
    return stream.getvalue()


def reopen(db, admin, identity, reason):
    row=batch(db,identity,True)
    if row.status not in {"closed","approved"}:raise Conflict("Only an unpaid closed settlement can be reopened")
    if any(line.payout_id for line in db.scalars(select(SettlementLine).where(SettlementLine.batch_id==row.id))):raise Conflict("Recorded payouts cannot be reopened")
    row.snapshot_history=[*row.snapshot_history,{"snapshot":output(db,row),"reason":reason,"by":str(admin.id),"at":datetime.now(UTC).isoformat()}]
    for line in db.scalars(select(SettlementLine).where(SettlementLine.batch_id==row.id)):db.delete(line)
    row.status="draft";row.closed_by=row.approved_by=None;row.closed_at=row.approved_at=None;row.rates=[]
    audit.record(db,actor_id=admin.id,action="settlement.reopened",entity_type="settlement_batch",entity_id=row.id,meta={"month":row.month,"reason":reason})
    db.commit();return output(db,row)
