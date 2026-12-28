"""Management money summary: client payments in, worker payouts out, and what is still owed both ways."""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta, tzinfo
from decimal import Decimal

from sqlalchemy import select

from app.models import Assignment, Order, PayrollRecord, User, WalletTransaction
from app.models.enums import AssignmentStatus, OrderStatus, PayrollStatus, WalletTxType
from app.models.production import StripeEvent
from app.payments.checkout import is_test_payment
from app.payments.terms import next_payment
from app.services import intake, stages
from app.services.operations import _DAILY_LIMIT, _aware, _payments

ROWS = 200
_APPROVED = (PayrollStatus.PAYABLE, PayrollStatus.HELD, PayrollStatus.PAID)
_WORKING = (
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
    AssignmentStatus.SUBMITTED_QA,
    AssignmentStatus.COMPLETED,
)


def _amounts(totals: dict) -> list[dict]:
    """Currencies are listed side by side, never converted."""
    return [{"currency": c, "amount": str(intake.money(v))} for c, v in sorted(totals.items()) if v]


def _received(db) -> list[dict]:
    seen: dict = defaultdict(int)
    rows = []
    for quote, paid_at, amount in _payments(db):
        seen[quote.id] += 1
        second = seen[quote.id] == 2
        part = "Second half" if second else "First half" if (quote.refunded_from or quote.payment_status) != "paid" or amount < quote.amount else "Full payment"
        session = quote.balance_session_id if second else quote.checkout_session_id
        rows.append({"quote": quote, "at": paid_at, "amount": amount, "part": part, "test": is_test_payment(session)})
    return rows


def _uncollected(db, order, quote, received: Decimal, now: datetime) -> tuple[Decimal, Decimal]:
    """What the client can pay now, and what follows once the transcript is ready."""
    if quote.payment_status == "refunded":
        return Decimal(0), Decimal(0)
    left = max(Decimal(0), quote.amount - received)
    waiting = order.status in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}
    if quote.accepted_at is None and waiting and not received and _aware(quote.expires_at) <= now:
        return Decimal(0), Decimal(0)  # The offer lapsed, so nobody owes it.
    due = next_payment(quote, stages.current(db, order, quote))
    ready = min(left, Decimal(due["amount"])) if due and due["payable"] else Decimal(0)
    return ready, left - ready


def _worker_balances(db) -> tuple[dict, dict]:
    """Approved pay not sent yet, and agreed pay for work that is not approved yet. Both are as of now."""
    balances: dict = defaultdict(Decimal)
    coming: dict = defaultdict(Decimal)
    recorded = set()
    for r in db.scalars(select(PayrollRecord)):
        recorded.add((r.order_id, r.worker_id, r.role))
        amount = Decimal(str(r.calculated_amount))
        if r.status in _APPROVED:
            balances[r.worker_id, r.currency] += amount
        else:
            coming[r.currency] += amount
    for tx in db.scalars(select(WalletTransaction).where(WalletTransaction.tx_type != WalletTxType.PAYROLL_CREDIT)):
        balances[tx.worker_id, tx.currency] += tx.amount  # Payouts are stored as negative amounts.
    owed: dict = defaultdict(Decimal)
    for (_worker, currency), amount in balances.items():
        owed[currency] += max(Decimal(0), amount)
    for task in db.scalars(select(Assignment).where(Assignment.status.in_(_WORKING), Assignment.worker_id.is_not(None))):
        if (task.order_id, task.worker_id, task.role) not in recorded:
            coming[task.pay_currency] += Decimal(str(task.estimated_pay or 0))
    return owed, coming


def summary(db, start: date | None = None, end: date | None = None, tz: tzinfo = UTC, *, window: timedelta | None = None) -> dict:
    """Payments count on the day they were made. Billed and awaiting cover the orders placed in the period."""
    now = datetime.now(UTC)
    cutoff = now - window if window else None
    if cutoff is not None:
        start = cutoff.astimezone(tz).date()
    today = now.astimezone(tz).date()
    end = min(end or today, today)

    def local(moment: datetime) -> date:
        return _aware(moment).astimezone(tz).date()

    def inside(moment: datetime) -> bool:
        if cutoff is not None:
            return cutoff <= _aware(moment) <= now
        return (start is None or start <= local(moment)) and local(moment) <= end

    received = _received(db)
    by_quote: dict = defaultdict(Decimal)
    for row in received:
        by_quote[row["quote"].id] += row["amount"]
    people = dict(db.execute(select(User.id, User.full_name)).all())
    orders = {o.id: o for o in db.scalars(select(Order))}

    billed = from_these = due_now = due_later = Decimal(0)
    awaiting = []
    for order in sorted(orders.values(), key=lambda o: _aware(o.created_at), reverse=True):
        quote = stages.quote_for(db, order) if inside(order.created_at) else None
        if quote is None:
            continue
        paid = by_quote[quote.id]
        ready, later = _uncollected(db, order, quote, paid, now)
        from_these, due_now, due_later = from_these + paid, due_now + ready, due_later + later
        billed += paid + ready + later
        if ready or later:
            awaiting.append(
                {
                    "order_id": str(order.id),
                    "reference": order.reference,
                    "client": people.get(order.client_id, ""),
                    "currency": quote.currency,
                    "price": str(quote.amount),
                    "paid": str(intake.money(paid)),
                    "due_now": str(intake.money(ready)),
                    "due_later": str(intake.money(later)),
                }
            )

    payments = [row for row in reversed(received) if inside(row["at"])]
    payouts = [
        tx
        for tx in db.scalars(
            select(WalletTransaction)
            .where(WalletTransaction.tx_type == WalletTxType.PAYOUT)
            .order_by(WalletTransaction.created_at.desc())
        )
        if inside(tx.created_at)
    ]
    sent: dict = defaultdict(Decimal)
    for tx in payouts:
        sent[tx.currency] -= tx.amount
    owed, coming = _worker_balances(db)
    collected = sum((row["amount"] for row in payments), Decimal(0))
    refunds = db.scalars(select(StripeEvent).where(StripeEvent.outcome == "refunded"))
    refunded = sum((Decimal(r.amount_cents) / 100 for r in refunds if inside(r.created_at)), Decimal(0))

    first = start or min([*(local(r["at"]) for r in payments), *(local(t.created_at) for t in payouts)], default=end)
    if start is None and end == today:  # A young account still gets a readable graph.
        first = min(first, (end.replace(day=1) - timedelta(days=150)).replace(day=1))
    unit = "day" if (end - first).days <= _DAILY_LIMIT else "month"

    def bucket(day: date) -> date:
        return day if unit == "day" else day.replace(day=1)

    money_in: dict = defaultdict(Decimal)
    money_out: dict = defaultdict(Decimal)
    for row in payments:
        money_in[bucket(local(row["at"]))] += row["amount"]
    for tx in payouts:
        if tx.currency == "USD":
            money_out[bucket(local(tx.created_at))] -= tx.amount
    days = dict.fromkeys(bucket(first + timedelta(days=n)) for n in range((end - first).days + 1))
    return {
        "clients": {
            "collected": str(intake.money(collected)),
            "refunded": str(intake.money(refunded)),
            "test_payments": str(intake.money(sum((r["amount"] for r in payments if r["test"]), Decimal(0)))),
            "billed": str(intake.money(billed)),
            "billed_collected": str(intake.money(from_these)),
            "due_now": str(intake.money(due_now)),
            "due_later": str(intake.money(due_later)),
            "awaiting": str(intake.money(due_now + due_later)),
        },
        "workers": {"paid": _amounts(sent), "owed": _amounts(owed), "in_progress": _amounts(coming)},
        "net": str(intake.money(collected - refunded - sent["USD"])),
        "unit": unit,
        "timeline": [
            {"date": d.isoformat(), "received": str(intake.money(money_in[d])), "paid_out": str(intake.money(money_out[d]))}
            for d in days
        ],
        "awaiting": awaiting[:ROWS],
        "payments_total": len(payments),
        "payments": [
            {
                "id": f"{row['quote'].id}-{row['at'].isoformat()}",
                "at": row["at"],
                "order_id": str(row["quote"].order_id),
                "reference": orders[row["quote"].order_id].reference,
                "client": people.get(orders[row["quote"].order_id].client_id, ""),
                "part": row["part"],
                "test": row["test"],
                "currency": row["quote"].currency,
                "amount": str(intake.money(row["amount"])),
            }
            for row in payments[:ROWS]
        ],
        "payouts_total": len(payouts),
        "payouts": [
            {
                "id": str(tx.id),
                "at": _aware(tx.created_at),
                "worker": people.get(tx.worker_id, ""),
                "note": tx.note,
                "currency": tx.currency,
                "amount": str(-tx.amount),
            }
            for tx in payouts[:ROWS]
        ],
    }
