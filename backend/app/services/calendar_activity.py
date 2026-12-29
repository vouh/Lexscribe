"""Calendar activity comes from actual timestamps and confirmed ledger entries."""

from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import or_, select

from app.models import Assignment, AuditLog, Order, User, WalletTransaction
from app.models.enums import WalletTxType
from app.models.production import DeliveryVersion
from app.services import audit_text, finance, working_months
from app.services.operations import _aware


def read(db, month: str | None, zone=UTC, permissions: set[str] | None = None) -> dict:
    permissions = permissions if permissions is not None else {"orders.view", "tasks.view", "audit.view"}
    first = date.fromisoformat(f"{month}-01") if month else datetime.now(UTC).astimezone(zone).date().replace(day=1)
    selected = working_months.calendar_month(first)
    # Include the leading and trailing cells of the six-week calendar grid.
    start = first - timedelta(days=(first.weekday() + 1) % 7)
    end = start + timedelta(days=42)
    lower, upper = (datetime.combine(d, time.min, zone).astimezone(UTC) for d in (start, end))
    days = defaultdict(lambda: {"collected": Decimal(0), "paid": Decimal(0), "orders": 0, "events": []})

    def add(key, kind, label, name, at, *, amount=None, currency=None, href=None, person=None):
        at = _aware(at)
        if not lower <= at < upper:
            return
        stamp = at.astimezone(zone).date().isoformat()
        days[stamp]["events"].append({"id": key, "kind": kind, "label": label, "name": name or "Untitled", "at": at.isoformat(),
                                      "amount": str(amount) if amount is not None else None, "currency": currency, "href": href, "person": person,
                                      "working_month": stamp[:7]})

    for row in finance._received(db):
        quote, at = row["quote"], row["at"]
        if not lower <= _aware(at) < upper:
            continue
        order = db.get(Order, quote.order_id)
        add(f"payment:{quote.id}:{at.isoformat()}", "payment", row["part"], order.matter_name if order else None, at,
            amount=row["amount"], currency=quote.currency, href=f"/admin/orders/{quote.order_id}", person=order.client.full_name if order and hasattr(order, "client") else None)
        if quote.currency == "USD":
            days[_aware(at).astimezone(zone).date().isoformat()]["collected"] += row["amount"]

    people = dict(db.execute(select(User.id, User.full_name)).all())
    for tx in db.scalars(select(WalletTransaction).where(WalletTransaction.tx_type == WalletTxType.PAYOUT, WalletTransaction.created_at >= lower, WalletTransaction.created_at < upper)):
        amount = abs(tx.amount)
        add(f"payout:{tx.id}", "payout", "Expert payment", people.get(tx.worker_id), tx.created_at, amount=amount, currency=tx.currency, href="/admin/finance?tab=payroll&view=payments")
        if tx.currency == "USD":
            days[_aware(tx.created_at).astimezone(zone).date().isoformat()]["paid"] += amount

    if "orders.view" in permissions:
        for order in db.scalars(select(Order).where(Order.created_at >= lower, Order.created_at < upper)):
            add(f"order:{order.id}", "order", "Order received", order.matter_name, order.created_at, href=f"/admin/orders/{order.id}", person=people.get(order.client_id))
            days[_aware(order.created_at).astimezone(zone).date().isoformat()]["orders"] += 1
        for delivery in db.scalars(select(DeliveryVersion).where(DeliveryVersion.pushed_at >= lower, DeliveryVersion.pushed_at < upper)):
            order = db.get(Order, delivery.order_id)
            add(f"delivery:{delivery.id}", "delivery", "Transcript delivered", order.matter_name if order else None, delivery.pushed_at, href=f"/admin/orders/{delivery.order_id}")

    if "tasks.view" in permissions:
        moments = [Assignment.created_at, Assignment.accepted_at, Assignment.submitted_at, Assignment.completed_at]
        tasks = db.scalars(select(Assignment).where(or_(*(column.between(lower, upper) for column in moments))))
        for task in tasks:
            for field, label in (("created_at", "Task added"), ("accepted_at", "Task started"), ("submitted_at", "Task submitted"), ("completed_at", "Task completed")):
                at = getattr(task, field)
                if at:
                    add(f"task:{task.id}:{field}", "task", label, task.order.matter_name, at, href=f"/admin/tasks/{task.id}/details", person=people.get(task.worker_id))

    if "audit.view" in permissions:
        logs = list(db.scalars(select(AuditLog).where(AuditLog.created_at >= lower, AuditLog.created_at < upper).order_by(AuditLog.created_at)))
        for row, explained in zip(logs, audit_text.explain(db, logs), strict=True):
            # Reads aren't business activity; lifecycle rows above already cover these events.
            if any(word in row.action for word in ("viewed", "downloaded", "opened")) or row.action in {"order.created", "order.placed", "payment.confirmed", "task.created", "delivery.pushed"}:
                continue
            add(f"activity:{row.id}", "activity", explained["label"], explained["about"]["value"] if explained["about"] else "System activity", row.created_at, person=people.get(row.actor_id))

    result = {}
    for stamp, values in days.items():
        result[stamp] = {**values, "collected": str(values["collected"]), "paid": str(values["paid"]), "events": sorted(values["events"], key=lambda e: (e["at"], e["id"]))}
    return {"month": working_months.out(selected), "days": result, "months": [working_months.out(m) for m in working_months.all_months(db)]}
