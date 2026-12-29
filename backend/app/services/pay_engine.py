"""The one place worker pay is worked out. Every page and report reads its figures from here.

A job's pay is always split into parts that add up to the agreed amount:

    total = on_balance + ready + held + disputed + pending

and for each worker and currency:

    owed = on_balance + ready + held + corrections - paid
    balance = on_balance + corrections - paid          (so owed = balance + ready + held)

Amounts are exact decimals. Currencies are listed side by side and never converted.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.core.errors import NotFound
from app.models import Assignment, PayrollRecord, User, Wallet, WalletTransaction, WorkerProfile
from app.models.enums import WORKER_ROLES, AssignmentStatus, PayrollStatus, UserStatus, WalletTxType
from app.services.intake import money

ZERO = Decimal("0.00")
# The part held back until a job's dispute window ends.
RETENTION = Decimal("0.05")
_WORKING = (
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
    AssignmentStatus.SUBMITTED_QA,
    AssignmentStatus.COMPLETED,
)


def retention(amount) -> Decimal:
    return money(Decimal(str(amount)) * RETENTION)


@dataclass(frozen=True)
class JobPay:
    total: Decimal
    on_balance: Decimal = ZERO  # Already added to the worker's balance.
    ready: Decimal = ZERO  # Approved, and can be added now.
    held: Decimal = ZERO  # Approved, but kept back until the hold ends.
    disputed: Decimal = ZERO  # Blocked by an open revision.
    pending: Decimal = ZERO  # Not approved yet.


def split(record: PayrollRecord, credited=0, now: datetime | None = None) -> JobPay:
    total = money(record.calculated_amount)
    if record.status == PayrollStatus.PAID:
        return JobPay(total, on_balance=total)
    # Money already on the balance stays there, even if a revision opens later.
    on_balance = min(total, money(credited or 0))
    left = total - on_balance
    if record.status == PayrollStatus.PENDING:
        return JobPay(total, on_balance, pending=left)
    if record.status == PayrollStatus.DISPUTED:
        return JobPay(total, on_balance, disputed=left)
    held = ZERO
    if record.status == PayrollStatus.HELD and not _hold_over(record, now or datetime.now(UTC)):
        held = min(left, money(record.retained_amount or 0))
    return JobPay(total, on_balance, ready=left - held, held=held)


def _hold_over(record: PayrollRecord, now: datetime) -> bool:
    ends = record.retention_release_at
    return ends is not None and (ends if ends.tzinfo else ends.replace(tzinfo=UTC)) <= now


def credits(db, worker_id: uuid.UUID | None = None) -> dict:
    """What has been added to balances for each payroll record."""
    query = select(WalletTransaction.payroll_record_id, func.sum(func.coalesce(WalletTransaction.source_amount, WalletTransaction.amount))).where(
        WalletTransaction.tx_type == WalletTxType.PAYROLL_CREDIT, WalletTransaction.payroll_record_id.is_not(None)
    )
    if worker_id:
        query = query.where(WalletTransaction.worker_id == worker_id)
    return dict(db.execute(query.group_by(WalletTransaction.payroll_record_id)).all())


@dataclass
class Account:
    """One worker's money in one currency."""

    in_progress: Decimal = ZERO
    disputed: Decimal = ZERO
    held: Decimal = ZERO
    ready: Decimal = ZERO
    on_balance: Decimal = ZERO
    corrections: Decimal = ZERO
    paid: Decimal = ZERO
    balance: Decimal = ZERO  # Added up from the ledger.
    stored: Decimal = field(default=ZERO, repr=False)  # The running figure kept on the wallet.

    @property
    def earned(self) -> Decimal:
        return self.on_balance + self.ready + self.held

    @property
    def owed(self) -> Decimal:
        return self.earned + self.corrections - self.paid

    @property
    def adds_up(self) -> bool:
        return self.balance == self.stored and self.owed == self.balance + self.ready + self.held

    def out(self) -> dict:
        names = ("in_progress", "disputed", "held", "ready", "on_balance", "corrections", "paid", "balance", "earned", "owed")
        return {**{name: str(money(getattr(self, name))) for name in names}, "adds_up": self.adds_up}


def accounts(db, worker_id: uuid.UUID | None = None) -> dict[tuple[uuid.UUID, str], Account]:
    """Everyone's money as of now, by worker and currency."""
    now = datetime.now(UTC)
    scope = db.info.get("site_month")
    if scope and scope.historical:
        now = scope.upper - timedelta(microseconds=1)

    def mine(query, column):
        return query.where(column == worker_id) if worker_id else query

    found: dict = defaultdict(Account)
    added = credits(db, worker_id)
    recorded = set()
    for r in db.scalars(mine(select(PayrollRecord), PayrollRecord.worker_id)):
        recorded.add((r.order_id, r.worker_id, r.role))
        account, job = found[r.worker_id, r.currency], split(r, added.get(r.id, 0), now)
        account.on_balance += job.on_balance
        account.ready += job.ready
        account.held += job.held
        account.disputed += job.disputed
        account.in_progress += job.pending
    working = select(Assignment).where(Assignment.status.in_(_WORKING), Assignment.worker_id.is_not(None))
    for task in db.scalars(mine(working, Assignment.worker_id)):
        if (task.order_id, task.worker_id, task.role) not in recorded:
            found[task.worker_id, task.pay_currency].in_progress += money(task.estimated_pay or 0)
    moved = mine(
        select(WalletTransaction.worker_id, WalletTransaction.currency, WalletTransaction.tx_type, func.sum(WalletTransaction.amount)),
        WalletTransaction.worker_id,
    ).group_by(WalletTransaction.worker_id, WalletTransaction.currency, WalletTransaction.tx_type)
    for owner, currency, kind, amount in db.execute(moved):
        account, amount = found[owner, currency], money(amount)
        account.balance += amount
        if kind == WalletTxType.PAYOUT:
            account.paid -= amount  # Payments are stored as negative amounts.
        elif kind != WalletTxType.PAYROLL_CREDIT:
            account.corrections += amount
    converted = select(WalletTransaction).where(WalletTransaction.tx_type == WalletTxType.PAYROLL_CREDIT, WalletTransaction.source_currency.is_not(None))
    for tx in db.scalars(mine(converted, WalletTransaction.worker_id)):
        found[tx.worker_id, tx.source_currency].on_balance -= money(tx.source_amount)
        found[tx.worker_id, tx.currency].on_balance += money(tx.amount)
    if scope and scope.historical:
        # Today's stored wallet is not the historical ledger balance. Reconstruct
        # the latter from the dated entries selected above; never overwrite a wallet.
        for account in found.values():
            account.stored = account.balance
    else:
        for wallet in db.scalars(mine(select(Wallet), Wallet.worker_id)):
            if wallet.balance or (wallet.worker_id, wallet.currency) in found:
                found[wallet.worker_id, wallet.currency].stored = money(wallet.balance)
    return dict(found)


def _pay_currencies(db) -> dict:
    """The currency each worker's balance is kept in."""
    chosen = {w: c or "USD" for w, c in db.execute(select(WorkerProfile.user_id, WorkerProfile.payout_currency))}
    return {**chosen, **dict(db.execute(select(Wallet.worker_id, Wallet.currency)).all())}


def overview(db, **period) -> dict:
    """Every worker with money in or on the way, plus active workers, and totals that are the sum of those rows."""
    found = accounts(db)
    from app.services.date_range import DateRange
    dates = DateRange(**period)
    active = None
    if dates.active:
        active = set(db.scalars(select(PayrollRecord.worker_id).where(*dates.conditions(PayrollRecord.created_at))))
        active.update(db.scalars(select(WalletTransaction.worker_id).where(*dates.conditions(WalletTransaction.created_at))))
        active.update(db.scalars(select(Assignment.worker_id).where(*dates.conditions(Assignment.created_at))))
        found = {key: account for key, account in found.items() if key[0] in active}
    currencies = _pay_currencies(db)
    people = {u.id: u for u in db.scalars(select(User))}
    have = {owner for owner, _ in found}
    for u in people.values():
        if u.role in WORKER_ROLES and u.status == UserStatus.ACTIVE and u.id not in have and (active is None or u.id in active):
            found[u.id, currencies.get(u.id, "USD")] = Account()
    totals: dict = defaultdict(Account)
    rows = []
    for (owner, currency), account in found.items():
        for name in ("in_progress", "disputed", "held", "ready", "on_balance", "corrections", "paid", "balance", "stored"):
            setattr(totals[currency], name, getattr(totals[currency], name) + getattr(account, name))
        user = people[owner]
        rows.append({
            "worker_id": str(owner), "worker": user.full_name, "username": user.username, "status": user.status.value,
            "currency": currency, "balance_currency": currencies.get(owner, "USD") == currency, **account.out(),
        })  # fmt: skip
    rows.sort(key=lambda r: (-Decimal(r["owed"]), r["worker"].lower(), r["currency"]))
    return {"workers": rows, "totals": [{"currency": c, **a.out()} for c, a in sorted(totals.items())]}


def statement(db, worker_id: uuid.UUID, **period) -> dict:
    """How one worker's figures are made up: each job, and each movement with the balance after it."""
    from app.services.date_range import DateRange
    dates = DateRange(**period)
    user = db.get(User, worker_id)
    if user is None:
        raise NotFound("Expert not found")
    records = db.scalars(select(PayrollRecord).where(PayrollRecord.worker_id == worker_id).order_by(PayrollRecord.created_at.desc())).all()
    names = {r.id: r.order.matter_name or r.order.reference for r in records}
    running: dict = defaultdict(lambda: ZERO)
    ledger = []
    moves = select(WalletTransaction).where(WalletTransaction.worker_id == worker_id)
    for tx in db.scalars(moves.order_by(WalletTransaction.created_at, WalletTransaction.id)):
        running[tx.currency] += money(tx.amount)
        if not dates.contains(tx.created_at):
            continue
        ledger.append({
            "id": str(tx.id), "at": tx.created_at, "kind": tx.tx_type.value, "currency": tx.currency, "amount": str(money(tx.amount)),
            "balance": str(running[tx.currency]), "note": names.get(tx.payroll_record_id) or tx.note,
        })  # fmt: skip
    return {
        "worker_id": str(user.id),
        "worker": user.full_name,
        "username": user.username,
        "accounts": [{"currency": c, **a.out()} for (_, c), a in sorted(accounts(db, worker_id).items(), key=lambda item: item[0][1])],
        "jobs": job_rows(db, [record for record in records if dates.contains(record.created_at)]),
        "ledger": ledger[::-1],
    }


def job_rows(db, records) -> list[dict]:
    now, added = datetime.now(UTC), credits(db)
    scope = db.info.get("site_month")
    if scope and scope.historical:
        now = scope.upper - timedelta(microseconds=1)
    people = dict(db.execute(select(User.id, User.full_name)).all())
    rows = []
    for r in records:
        job = split(r, added.get(r.id, 0), now)
        rows.append({
            "id": str(r.id), "order_id": str(r.order_id), "reference": r.order.reference, "matter_name": r.order.matter_name,
            "worker_id": str(r.worker_id), "worker": people.get(r.worker_id, ""), "role": r.role.value, "currency": r.currency,
            "amount": str(job.total), "on_balance": str(job.on_balance), "ready": str(job.ready), "retained": str(job.held),
            "disputed": str(job.disputed), "release_at": r.retention_release_at, "status": r.status.value, "paid_at": r.paid_at,
        })  # fmt: skip
    return rows
