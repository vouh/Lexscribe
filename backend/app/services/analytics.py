"""Works out what the figures mean: totals against the period before, trends, forecasts, risks, and suggestions to consider.

Every number here is calculated from the records. Nothing is guessed by a language model (see wording.py).
"""

import math
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from statistics import mean, median, stdev

from sqlalchemy import select

from app.models import Assignment, ContactMessage, Order, QaReview, User, WalletTransaction
from app.models.enums import AssignmentStatus, OrderStatus, QaOutcome, UserRole, WalletTxType
from app.models.production import DeliveryVersion, RevisionRequest, StripeEvent
from app.services import finance, stages, working_months
from app.services.date_range import DateRange
from app.services.operations import _DAILY_LIMIT, _aware, margin

ZERO = Decimal(0)
FEW = 5  # Below this many records, percentages say little.
_DONE = (OrderStatus.DELIVERED, OrderStatus.SETTLEMENT_ELIGIBLE)
_WORKING = (AssignmentStatus.WAITING_APPROVAL, AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED)
_ORDER = {"bad": 0, "warning": 1, "good": 2, "info": 3}


# --- The maths -------------------------------------------------------------------------------------------------------


def change(now, before) -> float | None:
    """Percentage change, or None when there is nothing to compare with."""
    return round(float((now - before) / abs(before) * 100), 1) if before else None


def trend(values: list[float]) -> tuple[float, bool]:
    """Least-squares slope per step, and whether it stands out from the ups and downs (|t| above 2)."""
    n = len(values)
    if n < 8:
        return 0.0, False
    mid, level = (n - 1) / 2, mean(values)
    spread = sum((i - mid) ** 2 for i in range(n))
    slope = sum((i - mid) * (v - level) for i, v in enumerate(values)) / spread
    left_over = sum((v - level - slope * (i - mid)) ** 2 for i, v in enumerate(values))
    error = math.sqrt(left_over / (n - 2) / spread)
    return slope, abs(slope) > 2 * error and slope != 0


def forecast(days: list[float], so_far: float, left: int) -> dict | None:
    """Total at the end of the month from finished days, with the range it should land in about 8 times out of 10."""
    if len(days) < 7 or sum(1 for v in days if v) < 3 or left < 1:
        return None
    expected = sum(days) + mean(days) * left
    margin_of_error = 1.28 * stdev(days) * math.sqrt(left)
    return {"expected": max(so_far, expected), "low": max(so_far, expected - margin_of_error), "high": max(so_far, expected + margin_of_error)}


def biggest_share(amounts: list[Decimal]) -> float:
    """What part of the total, in percent, comes from the largest amount."""
    total = sum(amounts)
    return float(max(amounts) / total * 100) if total else 0.0


def likely_range(hits: int, total: int) -> tuple[int, int]:
    """Wilson 95% range for a rate, in percent. Honest about small samples."""
    if not total:
        return 0, 100
    z, p = 1.96, hits / total
    middle, base = p + z * z / (2 * total), 1 + z * z / total
    reach = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total))
    return round((middle - reach) / base * 100), round((middle + reach) / base * 100)


# --- Periods ---------------------------------------------------------------------------------------------------------


@dataclass
class Span:
    lower: datetime | None
    upper: datetime

    def has(self, moment: datetime | None) -> bool:
        return moment is not None and (self.lower is None or self.lower <= _aware(moment)) and _aware(moment) < self.upper


@dataclass
class Period:
    span: Span
    before: Span | None
    tz: object
    now: datetime
    name: str | None = None
    before_name: str | None = None
    days_left: int = 0  # Whole days of a running working month from today on, today included.


def _midnight(day: date, tz) -> datetime:
    return datetime.combine(day, time.min, tz).astimezone(UTC)


def read_period(db, start=None, end=None, tz=UTC, window=None, now: datetime | None = None) -> Period:
    now = now or datetime.now(UTC)
    if window:
        lower = now - window
        return Period(Span(lower, now + timedelta(microseconds=1)), Span(lower - window, lower), tz, now)
    dates = DateRange(start, end, tz, now=now)
    today = now.astimezone(tz).date()
    span = Span(dates.lower, dates.upper or _midnight(today + timedelta(days=1), tz))
    if start is None:
        return Period(span, None, tz, now)
    last = min(end or today, today)
    length = (last - start).days + 1
    # Calendar dates define the period, including months with no stored records.
    candidate = working_months.calendar_month(start)
    month = candidate if candidate.start_date == start and candidate.end_date == end else None
    if month:
        previous = working_months.calendar_month(start - timedelta(days=1))
        before, versus = None, previous.name if previous else None
        if previous:
            stop = previous.end_date + timedelta(days=1)
            if end >= today:  # A running month is compared with the same number of days.
                same_days = previous.start_date + timedelta(days=length)
                if same_days < stop:
                    stop, versus = same_days, f"the first {_some(length, 'day')} of {previous.name}"
            before = Span(_midnight(previous.start_date, tz), _midnight(stop, tz))
        left = (end - today).days + 1 if end >= today else 0
        return Period(span, before, tz, now, month.name, versus, left)
    return Period(span, Span(_midnight(start - timedelta(days=length), tz), _midnight(start, tz)), tz, now)


# --- The records -----------------------------------------------------------------------------------------------------


@dataclass
class Facts:
    payments: list = field(default_factory=list)  # (at, amount, client, is a test)
    refunds: list = field(default_factory=list)  # (at, amount)
    payouts: list = field(default_factory=list)  # (at, amount) in USD
    other_payouts: list = field(default_factory=list)  # (at, currency)
    orders: list = field(default_factory=list)


def load_money(db) -> Facts:
    facts, now = Facts(), datetime.now(UTC)
    people = dict(db.execute(select(User.id, User.full_name)).all())
    orders = {o.id: o for o in db.scalars(select(Order))}
    paid: dict = defaultdict(lambda: ZERO)
    for row in finance._received(db):
        quote = row["quote"]
        paid[quote.id] += row["amount"]
        facts.payments.append((_aware(row["at"]), row["amount"], people.get(orders[quote.order_id].client_id, "Unknown"), row["test"]))
    for event in db.scalars(select(StripeEvent).where(StripeEvent.outcome == "refunded")):
        facts.refunds.append((_aware(event.created_at), Decimal(event.amount_cents) / 100))
    for tx in db.scalars(select(WalletTransaction).where(WalletTransaction.tx_type == WalletTxType.PAYOUT)):
        if tx.currency == "USD":
            facts.payouts.append((_aware(tx.created_at), -tx.amount))
        else:
            facts.other_payouts.append((_aware(tx.created_at), tx.currency))
    tasks = defaultdict(list)
    for task in db.scalars(select(Assignment)):
        tasks[task.order_id].append(task)
    for order in orders.values():
        quote = stages.quote_for(db, order)
        if quote is None:
            continue
        ready, later = finance._uncollected(db, order, quote, paid[quote.id], now)
        figures = margin(quote, tasks[order.id])
        # An order counts once its price is agreed or partly paid, and drops out when it is refunded.
        agreed = quote.payment_status != "refunded" and (quote.accepted_at is not None or paid[quote.id] > 0)
        facts.orders.append({
            "id": str(order.id), "at": _aware(order.created_at), "name": order.matter_name or order.reference, "agreed": agreed,
            "price": Decimal(str(quote.amount)), "due_now": ready, "due_later": later,
            # Work without an agreed worker pay yet would look like pure profit, so it has no margin.
            "margin": Decimal(figures["margin"]) if figures["margin"] is not None and figures["costs"] else None,
        })  # fmt: skip
    return facts


def _sum(rows, span: Span) -> Decimal:
    return sum((row[1] for row in rows if span.has(row[0])), ZERO)


def money_in(facts: Facts, span: Span) -> dict:
    orders = [o for o in facts.orders if o["agreed"] and span.has(o["at"])]
    costed = [o for o in orders if o["margin"] is not None]
    collected, refunded, paid = _sum(facts.payments, span), _sum(facts.refunds, span), _sum(facts.payouts, span)
    booked = sum((o["price"] for o in orders), ZERO)
    price = sum((o["price"] for o in costed), ZERO)
    return {
        "collected": collected, "refunded": refunded, "paid": paid, "kept": collected - refunded - paid,
        "orders": len(orders), "booked": booked, "average": booked / len(orders) if orders else None,
        "margin": sum((o["margin"] for o in costed), ZERO) / price * 100 if price else None,
    }  # fmt: skip


# --- What it means ---------------------------------------------------------------------------------------------------


@dataclass
class Finding:
    """`text` and `action` name their values in braces, so the wording can be improved without showing the values."""

    id: str
    tone: str
    title: str
    text: str
    values: dict = field(default_factory=dict)
    action: str | None = None
    href: str | None = None

    def out(self, better: str | None = None) -> dict:
        return {"id": self.id, "tone": self.tone, "title": self.title, "text": (better or self.text).format(**self.values),
                "action": self.action, "href": self.href}  # fmt: skip


def usd(value) -> str:
    value = Decimal(value).quantize(Decimal("0.01"))
    return f"{'-' if value < 0 else ''}${abs(value):,.2f}"


def _pct(value) -> str:
    return f"{abs(float(value)):.0f}%"


def _capital(text: str) -> str:
    return text[0].upper() + text[1:]


def _some(count: int, one: str, many: str | None = None) -> str:
    return f"{count} {one if count == 1 else many or one + 's'}"


def money_findings(db, facts: Facts, p: Period, now: dict, before: dict | None) -> tuple[list[Finding], dict | None]:
    found: list[Finding] = []
    versus = p.before_name or "the period before"
    if before and (before["collected"] or now["collected"]):
        diff = now["kept"] - before["kept"]
        if diff:
            found.append(Finding(
                "kept", "good" if diff > 0 else "warning", "More money kept" if diff > 0 else "Less money kept",
                "After refunds and expert payments you kept {kept}. That is {diff} "
                + ("more" if diff > 0 else "less") + " than {versus}, when it was {old}.",
                {"kept": usd(now["kept"]), "diff": usd(abs(diff)), "versus": versus, "old": usd(before["kept"])},
            ))  # fmt: skip
    if before and before["orders"] and now["orders"] and now["booked"] != before["booked"]:
        # Splits the change in sales into how many orders came in and how big they were.
        volume = (now["orders"] - before["orders"]) * before["average"]
        size = (now["average"] - before["average"]) * now["orders"]
        up = now["booked"] > before["booked"]
        by_number = abs(volume) >= abs(size)
        why = ("more" if volume > 0 else "fewer") + " orders" if by_number else ("larger" if size > 0 else "smaller") + " orders"
        found.append(Finding(
            "sales", "good" if up else "warning", "Sales are up" if up else "Sales are down",
            "Orders placed are worth {booked}, against {old} in {versus}. The main reason is " + why + ".",
            {"booked": usd(now["booked"]), "old": usd(before["booked"]), "versus": versus},
            None if up else "You could contact past clients and follow up open enquiries." if by_number else "Consider checking whether prices or job sizes have dropped.",
            None if up else "/admin/clients" if by_number else "/admin/finance?tab=payments",
        ))  # fmt: skip
    if before and now["margin"] is not None and before["margin"] is not None and abs(now["margin"] - before["margin"]) >= 5:
        up = now["margin"] > before["margin"]
        found.append(Finding(
            "margin", "good" if up else "warning", "Better profit per order" if up else "Lower profit per order",
            "For each $100 of agreed orders you keep {now} after expert pay. In {versus} it was {old}.",
            {"now": usd(now["margin"]), "versus": versus, "old": usd(before["margin"])},
            None if up else "You could compare prices and expert pay on the orders with the lowest profit.", None if up else "/admin/finance?tab=payments",
        ))  # fmt: skip
    losing = [o for o in facts.orders if o["agreed"] and o["margin"] is not None and o["margin"] < 0 and p.span.has(o["at"])]
    if losing:
        found.append(Finding(
            "losing", "bad", "Orders that lose money", "Expert pay is higher than the client price on {orders}. Together they lose {loss}.",
            {"orders": _some(len(losing), "order"), "loss": usd(-sum(o["margin"] for o in losing))},
            "Consider reviewing the price or the expert pay on these orders.", "/admin/finance?tab=payments",
        ))  # fmt: skip
    clients: dict = defaultdict(lambda: ZERO)
    for at, amount, client, _ in facts.payments:
        if p.span.has(at):
            clients[client] += amount
    if clients:
        share = biggest_share(list(clients.values()))
        top = max(clients, key=clients.get)
        if share >= 50:
            found.append(Finding(
                "one_client", "warning", "One client brings in most of the money",
                "{client} paid {share} of everything collected. If they stop ordering, most of the income goes with them."
                if len(clients) > 1 else "Every payment came from {client}. If they stop ordering, the income stops.",
                {"client": top, "share": _pct(share)}, "You could look for new clients, so you depend less on one.", "/admin/clients",
            ))  # fmt: skip
        elif len(clients) >= 3:
            found.append(Finding("spread", "good", "Income is spread out",
                                 "Money came from {clients}, and no client paid more than {share} of it.",
                                 {"clients": _some(len(clients), "client"), "share": _pct(math.ceil(share))}))  # fmt: skip
    due = sum((o["due_now"] for o in facts.orders if p.span.has(o["at"])), ZERO)
    waiting = sum(1 for o in facts.orders if p.span.has(o["at"]) and o["due_now"])
    if due:
        found.append(Finding("due", "warning", "Money you can collect now", "Clients can pay {due} today, on {orders}.",
                             {"due": usd(due), "orders": _some(waiting, "order")}, "You could send these clients a reminder.", "/admin/finance?tab=awaiting"))  # fmt: skip
    if now["refunded"]:
        found.append(Finding("refunds", "warning", "Money refunded", "You refunded {refunded}. That is {share} of what was collected."
                             if now["collected"] else "You refunded {refunded}, and nothing was collected in this period.",
                             {"refunded": usd(now["refunded"]), "share": _pct(now["refunded"] / now["collected"] * 100) if now["collected"] else ""},
                             "You could look into the reasons, to avoid more refunds.", "/admin/finance?tab=client-payments"))  # fmt: skip

    expected = None
    if p.span.lower:
        today = p.now.astimezone(p.tz).date()
        first = p.span.lower.astimezone(p.tz).date()
        per_day: dict = defaultdict(float)
        for at, amount, _, _ in facts.payments:
            if p.span.has(at):
                per_day[at.astimezone(p.tz).date()] += float(amount)
        stop = min(p.span.upper.astimezone(p.tz).date(), today)  # Today is not finished, so it is left out.
        days = [per_day[first + timedelta(days=n)] for n in range((stop - first).days)]
        slope, clear = trend(days)
        if clear:
            found.append(Finding("trend", "good" if slope > 0 else "warning", "Collections are growing" if slope > 0 else "Collections are slowing",
                                 "Day by day, the money coming in is " + ("rising" if slope > 0 else "falling") + " by about {step} a day.",
                                 {"step": usd(abs(slope))}))  # fmt: skip
        guess = forecast(days, float(now["collected"]), p.days_left) if p.days_left else None
        if guess:
            expected = {k: str(Decimal(v).quantize(Decimal("0.01"))) for k, v in guess.items()}
            found.append(Finding("forecast", "info", "Where this month is heading",
                                 "At this pace you will have collected about {expected} by the end of {month}. It will most likely be between {low} and {high}.",
                                 {**{k: usd(v) for k, v in expected.items()}, "month": p.name}))  # fmt: skip
    tests = sum((amount for at, amount, _, test in facts.payments if test and p.span.has(at)), ZERO)
    if tests:
        found.append(Finding("tests", "info", "Test payments are included", "{tests} of the money collected came from test payments, not real ones.", {"tests": usd(tests)}))
    others = sorted({currency for at, currency in facts.other_payouts if p.span.has(at)})
    if others:
        found.append(Finding("currency", "info", "Other currencies", "Payments to experts in {others} are not in these totals.", {"others": ", ".join(others)}))
    count = sum(1 for row in facts.payments if p.span.has(row[0]))
    if count < FEW:
        found.append(Finding("few", "info", "Not many payments yet", "Only {count} in this period, so percentages can jump a lot. You could choose a longer period for a steadier picture.",
                             {"count": _some(count, "payment")}))  # fmt: skip
    return found, expected


def load_work(db) -> dict:
    pushed: dict = {}
    for order_id, at in db.execute(select(DeliveryVersion.order_id, DeliveryVersion.pushed_at).where(DeliveryVersion.pushed_at.is_not(None))):
        pushed[order_id] = min(_aware(at), pushed.get(order_id, _aware(at)))
    return {
        "orders": [(_aware(at), pushed.get(oid), status in _DONE)
                   for oid, at, status in db.execute(select(Order.id, Order.created_at, Order.status))],
        "tasks": db.execute(select(Assignment.id, Assignment.worker_id, Assignment.status, Assignment.due_at, Assignment.submitted_at, Assignment.completed_at, Assignment.created_at)
                            .where(Assignment.status != AssignmentStatus.DECLINED)).all(),
        "reviews": db.execute(select(QaReview.created_at, Assignment.worker_id, QaReview.score, QaReview.outcome, QaReview.error_categories)
                              .join(Assignment, Assignment.id == QaReview.assignment_id)).all(),
        "revisions": list(db.scalars(select(RevisionRequest.created_at))),
        "enquiries": list(db.scalars(select(ContactMessage.created_at))),
        "clients": list(db.scalars(select(User.created_at).where(User.role == UserRole.CLIENT))),
    }  # fmt: skip


def _on_time(tasks) -> tuple[int, int]:
    timed = [t for t in tasks if t.due_at]
    return sum(1 for t in timed if _aware(t.submitted_at or t.completed_at) <= _aware(t.due_at)), len(timed)


def work_done(facts: dict, span: Span) -> dict:
    delivered = [(at, out) for at, out, _ in facts["orders"] if span.has(out)]
    done = [t for t in facts["tasks"] if span.has(t.completed_at)]
    reviews = [r for r in facts["reviews"] if span.has(r.created_at)]
    scores = [float(r.score) for r in reviews if r.score is not None]
    hits, timed = _on_time(done)
    return {
        "placed": sum(span.has(at) for at, _, _ in facts["orders"]),
        "delivered": len(delivered),
        "hours": median([(out - at).total_seconds() / 3600 for at, out in delivered]) if delivered else None,
        "tasks": len(done), "timed": timed, "hits": hits, "on_time": hits / timed * 100 if timed else None,
        "score": mean(scores) if scores else None, "reviews": len(reviews),
        "sent_back": sum(r.outcome != QaOutcome.PASS for r in reviews) / len(reviews) * 100 if reviews else None,
        "revisions": sum(span.has(at) for at in facts["revisions"]),
        "enquiries": sum(span.has(at) for at in facts["enquiries"]),
        "clients": sum(span.has(at) for at in facts["clients"]),
    }  # fmt: skip


def _long(hours: float) -> str:
    return _some(max(1, round(hours)), "hour") if hours < 48 else f"{hours / 24:.1f} days"


def work_findings(facts: dict, p: Period, now: dict, before: dict | None, names: dict | None) -> list[Finding]:
    found: list[Finding] = []
    versus = p.before_name or "the period before"
    late = [t for t in facts["tasks"] if p.span.has(t.created_at) and t.status in _WORKING and t.due_at and _aware(t.due_at) < p.now]
    if late:
        found.append(Finding("late", "bad", "Tasks past their deadline", "{tasks} should already be finished.", {"tasks": _some(len(late), "task")},
                             "You could contact the experts, or consider moving the work to someone else.", "/admin/tasks"))  # fmt: skip
    free = sum(1 for t in facts["tasks"] if p.span.has(t.created_at) and t.worker_id is None)
    if free:
        found.append(Finding("free", "warning", "Work without an expert", "{tasks} not been given to anyone.", {"tasks": f"{_some(free, 'task')} {'has' if free == 1 else 'have'}"},
                             "You could assign them now, to help orders arrive on time.", "/admin/tasks"))  # fmt: skip
    waiting = sum(1 for at, _, done in facts["orders"] if p.span.has(at) and not done)
    if waiting:
        length = (min(p.span.upper, p.now) - p.span.lower).total_seconds() / 86400 if p.span.lower else 0
        if now["delivered"] and length >= 1:
            clear = waiting / (now["delivered"] / length)
            found.append(Finding("backlog", "warning" if now["placed"] > now["delivered"] else "info", "Orders still open",
                                 "{open} open. At this period's pace, finishing the open work takes about {days}."
                                 + (" New orders are arriving faster than you deliver." if now["placed"] > now["delivered"] else ""),
                                 {"open": f"{_some(waiting, 'order')} {'is' if waiting == 1 else 'are'}", "days": _some(max(1, round(clear)), "day")},
                                 "You could give tasks to more experts, or consider later deadlines." if now["placed"] > now["delivered"] else None, "/admin/orders"))  # fmt: skip
        elif p.span.lower:
            found.append(Finding("backlog", "warning", "Nothing delivered", "No order was sent to a client in this period, and {open} still open.",
                                 {"open": f"{_some(waiting, 'order')} {'is' if waiting == 1 else 'are'}"}, "You could look at what is holding them up.", "/admin/orders"))  # fmt: skip
    if now["timed"]:
        low, high = likely_range(now["hits"], now["timed"])
        rate, few = now["on_time"], now["timed"] < 20
        found.append(Finding("on_time", "good" if rate >= 90 else "warning", "Work handed in on time" if rate >= 90 else "Too much work is late",
                             "{rate} of finished tasks were on time ({hits} of {total})."
                             + (" With so few tasks, the usual rate could be anywhere from {low} to {high}." if few else ""),
                             {"rate": _pct(rate), "hits": now["hits"], "total": now["timed"], "low": _pct(low), "high": _pct(high)},
                             None if rate >= 90 else "Consider longer deadlines, or fewer tasks at once, for the experts who are late.", "/admin/workers"))  # fmt: skip
    if before and now["hours"] and before["hours"] and abs(change(now["hours"], before["hours"])) >= 10:
        faster = now["hours"] < before["hours"]
        found.append(Finding("speed", "good" if faster else "warning", "Orders are finished faster" if faster else "Orders take longer",
                             "Half of the orders reached the client within {now}. In {versus} it was {old}.",
                             {"now": _long(now["hours"]), "versus": versus, "old": _long(before["hours"])}))  # fmt: skip
    if now["sent_back"] is not None:
        errors: Counter = Counter()
        for r in facts["reviews"]:
            if p.span.has(r.created_at):
                errors.update({k: int(v) for k, v in (r.error_categories or {}).items() if v})
        often = errors.most_common(1)
        bad = now["sent_back"] >= 25
        found.append(Finding("quality", "warning" if bad else "good", "Reviews send back too much work" if bad else "Quality is holding up",
                             "{back} of {reviews} did not pass." + (" The most common mistake is {mistake}." if often else ""),
                             {"back": _pct(now["sent_back"]), "reviews": _some(now["reviews"], "review"), "mistake": often[0][0].replace("_", " ") if often else ""},
                             "You could share guidance on this mistake in Resources." if bad and often else None, "/admin/qa"))  # fmt: skip
    if names is not None and now["tasks"] >= FEW:
        done = Counter(t.worker_id for t in facts["tasks"] if p.span.has(t.completed_at) and t.worker_id)
        if done:
            worker, count = done.most_common(1)[0]
            if count / now["tasks"] >= 0.6:
                found.append(Finding("one_worker", "warning", "One expert does most of the work", "{worker} finished {share} of all tasks. If they are away, orders will be late.",
                                     {"worker": names.get(worker, "One expert"), "share": _pct(count / now["tasks"] * 100)}, "Consider sharing tasks with more experts.", "/admin/workers"))  # fmt: skip
    if now["revisions"]:
        found.append(Finding("revisions", "warning", "Clients asked for corrections", "Clients asked for {revisions} in this period.",
                             {"revisions": _some(now["revisions"], "correction")}, "You could read the reasons and share them with the experts.", "/admin/orders"))  # fmt: skip
    return found


# --- Graphs and the full answer --------------------------------------------------------------------------------------


def _buckets(p: Period, moments: list[datetime]) -> list[tuple[datetime, datetime, str, str]]:
    """Hours for a day, days for up to two months, otherwise months. Each has a full and a short name."""
    if p.span.lower and p.span.upper - p.span.lower <= timedelta(hours=26) and p.before and p.name is None:
        steps = []
        at = p.span.lower
        while at < p.span.upper - timedelta(seconds=1):
            local = at.astimezone(p.tz)
            steps.append((at, min(at + timedelta(hours=1), p.span.upper), f"{local:%b} {local.day}, {local:%H:%M}", f"{local:%H:%M}"))
            at += timedelta(hours=1)
        return steps
    last = (p.span.upper - timedelta(microseconds=1)).astimezone(p.tz).date()
    first = p.span.lower.astimezone(p.tz).date() if p.span.lower else min([m.astimezone(p.tz).date() for m in moments], default=last)
    daily = (last - first).days <= _DAILY_LIMIT
    days, day = [], first if daily else first.replace(day=1)
    while day <= last:
        after = day + timedelta(days=1) if daily else (day + timedelta(days=32)).replace(day=1)
        lower = max(_midnight(day, p.tz), p.span.lower) if p.span.lower else _midnight(day, p.tz)
        name = f"{day:%b} {day.day}, {day.year}" if daily else f"{day:%B %Y}"
        days.append((lower, min(_midnight(after, p.tz), p.span.upper), name, f"{day:%b} {day.day}" if daily else f"{day:%b %y}"))
        day = after
    return days


def _money(value) -> str:
    return str(Decimal(value).quantize(Decimal("0.01")))


def _metric(key, label, kind, now, before, better="up", *, compare=True) -> dict:
    def show(value):
        return None if value is None else _money(value) if kind == "money" else round(float(value), 1)

    old = before[key] if before else None
    moved = change(now[key], old) if compare and now[key] is not None and old is not None else None
    return {"key": key, "label": label, "kind": kind, "value": show(now[key]), "before": show(old), "change": moved, "better": better}


def analyse(db, *, area: str = "finance", money: bool = True, workers: bool = True, **chosen) -> tuple[dict, list[Finding]]:
    """`area` is "finance" for money only, or "all" for everything. `money` and `workers` follow the person's access."""
    p = read_period(db, **chosen)
    findings: list[Finding] = []
    result: dict = {
        "period": {"name": p.name, "before": _capital(p.before_name) if p.before_name else None, "compared": p.before is not None, "days_left": p.days_left},
        "metrics": [], "graphs": [], "forecast": None, "clients": None, "orders": None, "workers": None,
    }  # fmt: skip
    if money:
        facts = load_money(db)
        now, before = money_in(facts, p.span), money_in(facts, p.before) if p.before else None
        found, result["forecast"] = money_findings(db, facts, p, now, before)
        findings += found
        result["metrics"] += [
            _metric("collected", "Collected from clients", "money", now, before),
            _metric("refunded", "Refunded", "money", now, before, "down"),
            _metric("paid", "Paid to experts", "money", now, before, None),
            _metric("kept", "Kept after refunds and pay", "money", now, before),
            _metric("booked", "Value of orders placed", "money", now, before),
            _metric("average", "Average order", "money", now, before),
            _metric("margin", "Profit on orders", "percent", now, before, compare=False),
        ]
        steps = _buckets(p, [row[0] for row in (*facts.payments, *facts.payouts)])
        spans = [Span(a, b) for a, b, _, _ in steps]
        names = {"labels": [s[2] for s in steps], "short": [s[3] for s in steps], "kind": "money"}
        came, went = [float(_sum(facts.payments, s)) for s in spans], [float(_sum(facts.payouts, s)) for s in spans]
        result["graphs"].append({"title": "Money in and out", **names, "series": [
            {"label": "Collected", "values": came}, {"label": "Paid to experts", "values": went}]})  # fmt: skip
        if p.before and steps:
            def total(values):
                return [round(sum(values[: i + 1]), 2) for i in range(len(values))]

            shift = p.span.lower - p.before.lower
            old = [float(_sum(facts.payments, Span(max(s.lower - shift, p.before.lower), min(s.upper - shift, p.before.upper)))) for s in spans]
            result["graphs"].append({"title": "Collections growth", **names, "series": [
                {"label": p.name or "This period", "values": total(came)}, {"label": _capital(p.before_name or "period before"), "values": total(old)}]})  # fmt: skip
        if not p.before:
            result["graphs"].append({"title": "Collections growth", **names, "series": [
                {"label": "Collected", "values": [round(sum(came[:i + 1]), 2) for i in range(len(came))]}]})
        if area == "finance":
            clients: dict = defaultdict(lambda: ZERO)
            for at, amount, client, _ in facts.payments:
                if p.span.has(at):
                    clients[client] += amount
            result["clients"] = [{"client": c, "amount": _money(a), "share": round(float(a / now["collected"] * 100), 1)}
                                 for c, a in sorted(clients.items(), key=lambda item: -item[1])[:10]]  # fmt: skip
            costed = [o for o in facts.orders if o["agreed"] and o["margin"] is not None and p.span.has(o["at"])]
            result["orders"] = [{"id": o["id"], "name": o["name"], "price": _money(o["price"]), "profit": _money(o["margin"]),
                                 "pct": round(float(o["margin"] / o["price"] * 100), 1) if o["price"] else None}
                                for o in sorted(costed, key=lambda o: o["margin"] / o["price"] if o["price"] else ZERO)[:10]]  # fmt: skip
    if area == "all":
        work = load_work(db)
        now, before = work_done(work, p.span), work_done(work, p.before) if p.before else None
        people = dict(db.execute(select(User.id, User.full_name)).all()) if workers else None
        findings += work_findings(work, p, now, before, people)
        result["metrics"] += [
            _metric("placed", "Orders placed", "count", now, before),
            _metric("delivered", "Orders delivered", "count", now, before),
            _metric("hours", "Usual time to deliver", "hours", now, before, "down"),
            _metric("tasks", "Tasks finished", "count", now, before),
            _metric("on_time", "Handed in on time", "percent", now, before, compare=False),
            _metric("score", "Average review score", "score", now, before, compare=False),
            _metric("sent_back", "Reviews not passed", "percent", now, before, "down", compare=False),
            _metric("revisions", "Corrections asked by clients", "count", now, before, "down"),
            _metric("enquiries", "Enquiries", "count", now, before),
            _metric("clients", "New clients", "count", now, before),
        ]
        steps = _buckets(p, [at for at, _, _ in work["orders"]])
        spans = [Span(a, b) for a, b, _, _ in steps]
        result["graphs"].append({"title": "Orders placed and delivered", "labels": [s[2] for s in steps], "short": [s[3] for s in steps], "kind": "count", "series": [
            {"label": "Placed", "values": [sum(s.has(at) for at, _, _ in work["orders"]) for s in spans]},
            {"label": "Delivered", "values": [sum(s.has(out) for _, out, _ in work["orders"]) for s in spans]}]})  # fmt: skip
        if workers:
            rows = []
            for worker, name in people.items():
                mine = [t for t in work["tasks"] if t.worker_id == worker]
                done = [t for t in mine if p.span.has(t.completed_at)]
                checks = [r for r in work["reviews"] if r.worker_id == worker and p.span.has(r.created_at)]
                working = [t for t in mine if p.span.has(t.created_at) and t.status in _WORKING]
                if not done and not checks and not working:
                    continue
                hits, timed = _on_time(done)
                scores = [float(r.score) for r in checks if r.score is not None]
                rows.append({"id": str(worker), "worker": name, "done": len(done), "on_time": round(hits / timed * 100) if timed else None,
                             "score": round(mean(scores), 1) if scores else None, "not_passed": sum(r.outcome != QaOutcome.PASS for r in checks),
                             "working": len(working), "late": sum(1 for t in working if t.due_at and _aware(t.due_at) < p.now)})  # fmt: skip
            result["workers"] = sorted(rows, key=lambda r: (-r["done"], r["worker"].lower()))
    if area == "all" and workers:
        from app.services.operations_metrics import figures
        operational = figures(db, p.span)
        prior = figures(db, p.before) if p.before else None
        for key, label, kind, direction in (
            ("transcribed_minutes", "Transcription completed · audio minutes", "count", "up"),
            ("proofread_minutes", "Proofreading completed · audio minutes", "count", "up"),
            ("ai_failed", "Assistance runs failed", "count", "down"),
            ("ai_correction", "Assisted text corrected", "percent", "down"),
            ("page_difference", "Final pages above estimate", "count", "down"),
        ):
            result["metrics"].append(_metric(key, label, kind, operational, prior, direction))
    findings.sort(key=lambda f: _ORDER[f.tone])
    result["findings"] = [f.out() for f in findings]
    return result, findings


def calendar(db, tz=UTC) -> dict:
    """Money and orders for each day, and the totals of every working month."""
    facts = load_money(db)
    placed = [_aware(at) for at in db.scalars(select(Order.created_at))]
    days: dict = defaultdict(lambda: {"collected": ZERO, "paid": ZERO, "orders": 0})
    for at, amount, *_ in facts.payments:
        days[at.astimezone(tz).date()]["collected"] += amount
    for at, amount in facts.payouts:
        days[at.astimezone(tz).date()]["paid"] += amount
    for at in placed:
        days[at.astimezone(tz).date()]["orders"] += 1
    months = []
    for month in working_months.all_months(db):
        span = Span(_midnight(month.start_date, tz), _midnight(month.end_date + timedelta(days=1), tz))
        figures = money_in(facts, span)
        months.append({**working_months.out(month), "orders": sum(span.has(at) for at in placed),
                       **{k: _money(figures[k]) for k in ("collected", "refunded", "paid", "kept")}})  # fmt: skip
    return {"months": months, "days": {d.isoformat(): {**v, "collected": _money(v["collected"]), "paid": _money(v["paid"])} for d, v in days.items()}}
