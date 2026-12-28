"""Management read models: overview, order detail, margins, audit search and CSV exports."""

import csv
import io
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from decimal import Decimal

from sqlalchemy import func, or_, select, true

from app.models import Assignment, AuditLog, ContactMessage, Order, PayrollRecord, TaskClaim, User
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, PayrollStatus, UserStatus
from app.models.production import DeliveryVersion, PaymentEvent, Quote, RevisionRequest
from app.services import audit_text, intake

_OPEN_TASKS = (AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED)
_DAILY_LIMIT = 62  # Overview graphs show days up to about two months, then months.


def _count(db, model, *where) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where)) or 0


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def overview(db, start: date | None = None, end: date | None = None, tz: tzinfo = UTC, *, window: timedelta | None = None) -> dict:
    """The period covers the cards and graphs. What needs attention and what is due is always about now."""
    now = datetime.now(UTC)
    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    pending_release = _count(
        db, Assignment, Assignment.role == "proofreader", Assignment.status == AssignmentStatus.SUBMITTED_QA
    )
    needs = [
        ("Orders awaiting intake review", _count(db, Order, Order.status.in_((OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW))), "/admin/orders"),
        ("Orders ready to assign", by_status.get(OrderStatus.ELIGIBILITY_CHECK, 0), "/admin/tasks"),
        ("Task claims to approve", _count(db, Assignment, Assignment.status == AssignmentStatus.WAITING_APPROVAL), "/admin/tasks/claims"),
        ("Transcripts ready for release", pending_release, "/admin/tasks"),
        ("Revision requests", _count(db, RevisionRequest, RevisionRequest.status == "requested"), "/admin/orders"),
        ("Accounts to approve", _count(db, User, User.status == UserStatus.PENDING), "/admin/settings?tab=users"),
        ("New enquiries", _count(db, ContactMessage, ContactMessage.status == "new"), "/admin/contact-messages"),
    ]  # fmt: skip
    due = db.scalars(
        select(Assignment)
        .where(Assignment.status.in_(_OPEN_TASKS), Assignment.due_at <= now + timedelta(hours=48))
        .order_by(Assignment.due_at)
        .limit(10)
    )
    return {
        **_figures(db, start, end, tz, now, window=window),
        "needs_attention": [{"label": label, "count": n, "href": href} for label, n, href in needs],
        "deadlines": [
            {
                "order_id": str(a.order_id),
                "reference": a.order.reference,
                "role": a.role.value,
                "worker": a.worker.full_name if a.worker else None,
                "due_at": a.due_at,
                "overdue": _aware(a.due_at) <= now,
            }
            for a in due
        ],
        "payroll": _payroll_totals(db),
    }


_NEEDS_PERMISSION = {"/admin/orders": "orders.view", "/admin/tasks": "tasks.view", "/admin/tasks/claims": "tasks.view",
                     "/admin/settings?tab=users": "users.view", "/admin/contact-messages": "enquiries.view"}  # fmt: skip


def for_staff(data: dict, permissions: set[str]) -> dict:
    """The overview without the figures and links this person's role does not cover."""
    data["needs_attention"] = [n for n in data["needs_attention"] if _NEEDS_PERMISSION[n["href"]] in permissions]
    if "tasks.view" not in permissions:
        data["deadlines"] = []
    if "finance.view" not in permissions:
        data["kpis"] |= {"received": None, "still_to_pay": None}
        data["timeline"] = [day | {"received": None, "received_total": None} for day in data["timeline"]]
        data["payroll"] = None
    return data


def _payments(db) -> list[tuple[Quote, datetime, Decimal]]:
    """Every confirmed client payment with its date and amount. Half-and-half quotes have one entry per half."""
    events: dict = {}
    for quote, paid_at in db.execute(
        select(Quote, PaymentEvent.created_at)
        .join(PaymentEvent, PaymentEvent.quote_id == Quote.id)
        .order_by(PaymentEvent.created_at)
    ):
        events.setdefault(quote.id, (quote, []))[1].append(_aware(paid_at).astimezone(UTC))
    result = []
    for quote, dates in events.values():
        # A refund does not change what was paid at the time. It is counted separately.
        whole = (quote.refunded_from or quote.payment_status) == "paid"
        if not whole:
            dates = dates[:1]
        share = quote.amount / (len(dates) if whole else 2)
        result += [(quote, paid_at, share) for paid_at in dates]
    return result


def _figures(db, start: date | None, end: date | None, tz: tzinfo, now: datetime, *, window: timedelta | None = None) -> dict:
    """Overview cards/graphs for whole local dates, or an exact rolling window ending now."""
    cutoff = now - window if window else None
    if cutoff is not None:
        start = cutoff.astimezone(tz).date()
    today = now.astimezone(tz).date()
    end = min(end or today, today)

    def local(moment: datetime) -> date:
        return _aware(moment).astimezone(tz).date()

    def inside(moment: datetime | None) -> bool:
        if cutoff is not None:
            return moment is not None and cutoff <= _aware(moment) <= now
        return moment is not None and (start is None or start <= local(moment)) and local(moment) <= end

    def recent(column):
        """Leaves older rows in the database. `inside` then applies the exact days."""
        if cutoff is not None:
            return column >= cutoff
        return column >= datetime.combine(start, time.min, tz).astimezone(UTC) if start else true()

    placed = db.execute(select(Order.id, Order.status, Order.created_at).where(recent(Order.created_at))).all()
    placed = [row for row in placed if inside(row.created_at)]
    ids = {row.id for row in placed}
    payments = _payments(db)
    received: dict = defaultdict(Decimal)
    for quote, _paid_at, amount in payments:
        received[quote.id] += amount
    payments = [(paid_at, amount) for _quote, paid_at, amount in payments if inside(paid_at)]
    accepted = db.scalars(select(Quote).join(Order, Order.accepted_quote_id == Quote.id))
    owed = sum((max(Decimal(0), q.amount - received[q.id]) for q in accepted if q.order_id in ids), Decimal(0))

    # A transcription is the transcriber's task, not its proofreading.
    tasks = db.execute(
        select(Assignment.status, Assignment.accepted_at, Assignment.completed_at).where(
            Assignment.role == AssignmentRole.TRANSCRIBER,
            or_(recent(Assignment.accepted_at), recent(Assignment.completed_at)),
        )
    ).all()
    everything = start is None and end == today
    started = [t.accepted_at for t in tasks if inside(t.accepted_at)]
    completed = [t.completed_at for t in tasks if inside(t.completed_at)]
    active = [t for t in tasks if t.status in (*_OPEN_TASKS, AssignmentStatus.SUBMITTED_QA)]
    done = [t for t in tasks if t.status == AssignmentStatus.COMPLETED]
    if not everything:
        active = [t for t in active if inside(t.accepted_at)]
        done = [t for t in done if inside(t.completed_at)]

    by_status = Counter(row.status for row in placed)
    moments = [*(row.created_at for row in placed), *(paid_at for paid_at, _ in payments), *started, *completed]
    first = start or min(map(local, moments), default=end)
    if everything:  # A young account still gets a readable graph.
        first = min(first, (end.replace(day=1) - timedelta(days=150)).replace(day=1))
    unit = "day" if (end - first).days <= _DAILY_LIMIT else "month"

    def bucket(day: date) -> date:
        return day if unit == "day" else day.replace(day=1)

    days = dict.fromkeys(bucket(first + timedelta(days=n)) for n in range((end - first).days + 1))
    counts = [Counter(bucket(local(m)) for m in group) for group in ([r.created_at for r in placed], started, completed)]
    income: dict = defaultdict(Decimal)
    for paid_at, amount in payments:
        income[bucket(local(paid_at))] += amount
    timeline, running = [], Decimal(0)
    for day in days:
        running += income[day]
        timeline.append(
            {
                "date": day.isoformat(),
                "orders": counts[0][day],
                "started": counts[1][day],
                "completed": counts[2][day],
                "received": str(intake.money(income[day])),
                "received_total": str(intake.money(running)),
            }
        )
    return {
        "orders_by_status": {s.value: by_status[s] for s in OrderStatus},
        "kpis": {
            "orders": len(placed),
            "received": str(intake.money(running)),
            "still_to_pay": str(intake.money(owed)),
            "transcriptions_active": len(active),
            "transcriptions_completed": len(done),
        },
        "unit": unit,
        "timeline": timeline,
    }


def _payroll_totals(db) -> list[dict]:
    rows = db.execute(
        select(PayrollRecord.currency, PayrollRecord.status, func.sum(PayrollRecord.calculated_amount)).group_by(
            PayrollRecord.currency, PayrollRecord.status
        )
    )
    totals: dict = defaultdict(dict)
    for currency, status, amount in rows:
        totals[currency][status.value] = str(intake.money(amount or 0))
    return [
        {"currency": currency, **{s.value: values.get(s.value, "0.00") for s in PayrollStatus}}
        for currency, values in sorted(totals.items())
    ]


def margin(quote: Quote | None, tasks: list[Assignment]) -> dict:
    """Client price less agreed task pay. Pay in another currency is listed but never converted."""
    costs: dict[str, Decimal] = defaultdict(Decimal)
    for task in tasks:
        if task.status != AssignmentStatus.DECLINED:
            costs[task.pay_currency] += Decimal(str(task.estimated_pay or 0))
    costs = {c: v for c, v in costs.items() if v}
    comparable = quote is not None and set(costs) <= {quote.currency}
    price = Decimal(str(quote.amount)) if quote else None
    net = price - sum(costs.values()) if comparable else None
    return {
        "price": str(price) if price is not None else None,
        "currency": quote.currency if quote else None,
        "costs": [{"currency": c, "amount": str(intake.money(v))} for c, v in sorted(costs.items())],
        "margin": str(intake.money(net)) if net is not None else None,
        "margin_pct": round(float(net / price * 100), 1) if net is not None and price else None,
    }


def _current_quote(db, order):
    return db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else intake.latest_quote(db, order.id)


def margins(db) -> list[dict]:
    tasks = defaultdict(list)
    for task in db.scalars(select(Assignment)):
        tasks[task.order_id].append(task)
    result = []
    for order in db.scalars(select(Order).order_by(Order.created_at.desc()).limit(500)):
        quote = _current_quote(db, order)
        if quote is None and not tasks[order.id]:
            continue
        result.append(
            {
                "order_id": str(order.id),
                "reference": order.reference,
                "status": order.status.value,
                "payment_status": quote.payment_status if quote else None,
                **margin(quote, tasks[order.id]),
            }
        )
    return result


def order_detail(db, order: Order) -> dict:
    client = db.get(User, order.client_id)
    tasks = list(db.scalars(select(Assignment).where(Assignment.order_id == order.id).order_by(Assignment.created_at)))
    return {
        **intake.order_out(db, order, include_intake=True),
        "client": {"name": "LexScribe", "email": ""} if intake.company_owned(db, order) else {"name": client.full_name, "email": client.email},
        "tasks": [
            {
                "id": str(t.id),
                "role": t.role.value,
                "status": t.status.value,
                "worker": t.worker.full_name if t.worker else None,
                "due_at": t.due_at,
                "pay": str(t.estimated_pay),
                "currency": t.pay_currency,
            }
            for t in tasks
        ],
        "taskers": _order_taskers(db, tasks),
        "quotes": [
            intake.quote_out(q)
            for q in db.scalars(select(Quote).where(Quote.order_id == order.id).order_by(Quote.created_at.desc()))
        ],
        "deliveries": intake.deliveries_out(db, order),
        "revisions": [
            {
                "id": str(r.id),
                "reason": r.reason,
                "status": r.status,
                "decision_notes": r.decision_notes,
                "created_at": r.created_at,
            }
            for r in db.scalars(
                select(RevisionRequest)
                .where(RevisionRequest.order_id == order.id)
                .order_by(RevisionRequest.created_at.desc())
            )
        ],
        "margin": margin(_current_quote(db, order), tasks),
        "history": _history(db, order),
    }


def _order_taskers(db, tasks):
    """Current assignees and previous workers recorded as having started work."""
    result = []
    for task in tasks:
        if task.worker is not None:
            result.append({"task_id": str(task.id), "worker_id": str(task.worker_id), "worker": task.worker.full_name,
                           "role": task.role.value, "status": task.status.value, "current": True,
                           "pay": str(task.estimated_pay), "currency": task.pay_currency, "due_at": task.due_at})
    if tasks:
        rows = db.execute(select(TaskClaim, User, Assignment).join(User, User.id == TaskClaim.worker_id)
                          .join(Assignment, Assignment.id == TaskClaim.assignment_id)
                          .where(TaskClaim.assignment_id.in_([t.id for t in tasks]), TaskClaim.status == "withdrawn")
                          .order_by(TaskClaim.claimed_at)).all()
        for claim, worker, task in rows:
            if worker.id == task.worker_id:
                continue
            result.append({"task_id": str(task.id), "worker_id": str(worker.id), "worker": worker.full_name,
                           "role": task.role.value, "status": "reassigned", "current": False,
                           "pay": None, "currency": task.pay_currency, "due_at": task.due_at})
        # Older/reworked assignments may have acceptance records without a
        # withdrawn claim. Include their actual participants once each.
        by_id = {str(t.id): t for t in tasks}
        seen = {(row["task_id"], row["worker_id"]) for row in result}
        accepted = db.execute(select(AuditLog, User).join(User, User.id == AuditLog.actor_id)
                              .where(AuditLog.entity_type == "assignment", AuditLog.entity_id.in_(list(by_id)),
                                     AuditLog.action == "assignment.accepted")
                              .order_by(AuditLog.created_at)).all()
        for entry, worker in accepted:
            task = by_id[entry.entity_id]
            key = (str(task.id), str(worker.id))
            if key in seen:
                continue
            seen.add(key)
            result.append({"task_id": str(task.id), "worker_id": str(worker.id), "worker": worker.full_name,
                           "role": task.role.value, "status": "reassigned", "current": False,
                           "pay": None, "currency": task.pay_currency, "due_at": task.due_at})
    return result


def _history(db, order) -> list[dict]:
    return [_audit_row(row, name) for row, name in db.execute(order_audit_query(db, order).limit(200))]


def order_audit_query(db, order):
    """Audit rows for an order and the records that belong to it, newest first."""
    ids = [str(order.id)]
    for model in (Assignment, Quote, RevisionRequest, DeliveryVersion):
        ids += [str(i) for i in db.scalars(select(model.id).where(model.order_id == order.id))]
    return (
        select(AuditLog, User.full_name)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .where(AuditLog.entity_id.in_(ids))
        .order_by(AuditLog.created_at.desc())
    )


def _audit_row(row: AuditLog, name: str | None) -> dict:
    return {
        "id": str(row.id),
        "actor_id": str(row.actor_id) if row.actor_id else None,
        "actor": name or "System",
        "action": row.action,
        "entity_type": row.entity_type,
        "entity_id": row.entity_id,
        "details": row.meta,
        "created_at": row.created_at,
    }


def audit_search(db, *, q="", since=None, until=None, offset=0, limit=50, plain=False) -> dict:
    """`plain` adds what each entry means in everyday words, for the Audit Logs page."""
    where = []
    if q.strip():
        term = f"%{q.strip()}%"
        order_id = db.scalar(select(Order.id).where(Order.reference == q.strip().upper()))
        where.append(
            or_(
                AuditLog.action.ilike(term),
                AuditLog.action.in_(audit_text.matching(q)),
                AuditLog.entity_id.ilike(term),
                User.full_name.ilike(term),
                User.email.ilike(term),
                *([AuditLog.entity_id == str(order_id)] if order_id else []),
            )
        )
    if since:
        where.append(AuditLog.created_at >= since)
    if until:
        where.append(AuditLog.created_at < until)
    base = select(AuditLog, User.full_name).outerjoin(User, User.id == AuditLog.actor_id).where(*where)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.execute(base.order_by(AuditLog.created_at.desc(), AuditLog.id).offset(offset).limit(limit)).all()
    items = [_audit_row(r, n) for r, n in rows]
    if plain:
        items = [item | text for item, text in zip(items, audit_text.explain(db, [r for r, _ in rows]), strict=True)]
    return {"total": total, "items": items}


def payroll(db) -> list[dict]:
    return [
        {
            "id": str(r.id),
            "order_id": str(r.order_id),
            "reference": r.order.reference,
            "worker_id": str(r.worker_id),
            "worker": name,
            "role": r.role.value,
            "currency": r.currency,
            "amount": str(r.calculated_amount),
            "retained": str(r.retained_amount),
            "release_at": r.retention_release_at,
            "status": r.status.value,
            "paid_at": r.paid_at,
        }
        for r, name in db.execute(
            select(PayrollRecord, User.full_name)
            .join(User, User.id == PayrollRecord.worker_id)
            .order_by(PayrollRecord.created_at.desc())
        )
    ]


def to_csv(rows: list[dict], columns: list[str]) -> str:
    """CSV text. Leading formula characters are quoted so a spreadsheet never executes stored text."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(columns)
    for row in rows:
        cells = ["" if row.get(c) is None else str(row[c]) for c in columns]
        writer.writerow(["'" + c if c[:1] in ("=", "+", "-", "@", "\t", "\r") else c for c in cells])
    return out.getvalue()
