"""Management read models: overview, order detail, margins, audit search and CSV exports."""

import csv
import io
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, or_, select

from app.models import Assignment, AuditLog, ContactMessage, Order, PayrollRecord, RedactionRequest, User
from app.models.enums import AssignmentStatus, OrderStatus, PayrollStatus, RedactionStatus, UserStatus
from app.models.production import DeliveryVersion, PaymentEvent, Quote, RevisionRequest
from app.services import intake

_OPEN_TASKS = (AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED)


def _count(db, model, *where) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where)) or 0


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def overview(db, now: datetime | None = None) -> dict:
    now = now or datetime.now(UTC)
    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    pending_release = _count(
        db, Assignment, Assignment.role == "proofreader", Assignment.status == AssignmentStatus.SUBMITTED_QA
    )
    needs = [
        ("Orders awaiting intake review", _count(db, Order, Order.status.in_((OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW))), "/admin/orders"),
        ("Orders ready to assign", by_status.get(OrderStatus.ELIGIBILITY_CHECK, 0), "/admin/tasks"),
        ("Task claims to approve", _count(db, Assignment, Assignment.status == AssignmentStatus.WAITING_APPROVAL), "/admin/tasks"),
        ("Transcripts ready for release", pending_release, "/admin/tasks"),
        ("Redaction decisions", _count(db, RedactionRequest, RedactionRequest.status.in_((RedactionStatus.PENDING_APPROVAL, RedactionStatus.PENDING_REVIEW))), "/admin/redactions"),
        ("Revision requests", _count(db, RevisionRequest, RevisionRequest.status == "requested"), "/admin/orders"),
        ("Accounts to approve", _count(db, User, User.status == UserStatus.PENDING), "/admin/users"),
        ("New contact messages", _count(db, ContactMessage, ContactMessage.status == "new"), "/admin/contact-messages"),
    ]  # fmt: skip
    due = db.scalars(
        select(Assignment)
        .where(Assignment.status.in_(_OPEN_TASKS), Assignment.due_at <= now + timedelta(hours=48))
        .order_by(Assignment.due_at)
        .limit(10)
    )
    return {
        "orders_by_status": {s.value: by_status.get(s, 0) for s in OrderStatus},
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
        "revenue": _revenue(db, now),
        "payroll": _payroll_totals(db),
    }


def _revenue(db, now: datetime) -> list[dict]:
    """Confirmed client payments for the last six months. A deposit counts as half until the balance clears."""
    months, year, month = [], now.year, now.month
    for _ in range(6):
        months.append((year, month))
        year, month = (year - 1, 12) if month == 1 else (year, month - 1)
    totals = {m: Decimal(0) for m in reversed(months)}
    first: dict = {}
    for quote, paid_at in db.execute(
        select(Quote, PaymentEvent.created_at)
        .join(PaymentEvent, PaymentEvent.quote_id == Quote.id)
        .order_by(PaymentEvent.created_at)
    ):
        first.setdefault(quote.id, (quote, paid_at))
    for quote, paid_at in first.values():
        key = (paid_at.year, paid_at.month)
        if key in totals:
            totals[key] += quote.amount if quote.payment_status == "paid" else quote.amount / 2
    return [
        {"month": f"{y}-{m:02d}", "amount": str(intake.money(v)), "currency": "USD"} for (y, m), v in totals.items()
    ]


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
        "client": {"name": client.full_name, "email": client.email},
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


def audit_search(db, *, q="", since=None, until=None, offset=0, limit=50) -> dict:
    where = []
    if q.strip():
        term = f"%{q.strip()}%"
        order_id = db.scalar(select(Order.id).where(Order.reference == q.strip().upper()))
        where.append(
            or_(
                AuditLog.action.ilike(term),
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
    rows = db.execute(base.order_by(AuditLog.created_at.desc(), AuditLog.id).offset(offset).limit(limit))
    return {"total": total, "items": [_audit_row(r, n) for r, n in rows]}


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
