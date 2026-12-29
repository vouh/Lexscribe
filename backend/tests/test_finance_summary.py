"""Finance overview: money in, money out, and what is still owed, for a chosen period."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models import PayrollRecord
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, PayrollStatus, UserRole
from app.models.production import PaymentEvent, Quote
from tests.conftest import make_assignment, make_order, make_worker, token_for


def test_finance_totals_periods_and_access(client, db):
    now = datetime.now(UTC)
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)

    def order(price, status, payments=(), age=0, **quote):
        row = make_order(db)
        row.created_at = now - timedelta(days=age)
        q = Quote(order_id=row.id, amount=Decimal(price), breakdown={}, payment_status=status,
                  **{"expires_at": now + timedelta(days=1), "payment_plan": "split", **quote})
        db.add(q)
        if q.expires_at > now:
            q.accepted_at = now  # This helper represents agreed invoices, not pending quotations.
        db.flush()
        row.accepted_quote_id = q.id
        for n, days in enumerate(payments):
            db.add(PaymentEvent(provider_id=f"{q.id}-{n}", quote_id=q.id, created_at=now - timedelta(days=days)))
        db.commit()
        return row

    def view(**period):
        response = client.get("/api/v1/admin/finance", params=period, headers=token_for(admin))
        assert response.status_code == 200, response.text
        return response.json()

    empty = view()
    assert empty["clients"]["collected"] == empty["clients"]["awaiting"] == empty["net"] == "0.00"
    assert empty["workers"] == {"paid": [], "owed": [], "in_progress": []} and len(empty["timeline"]) == 6

    half = order("100.00", "deposit_paid", [0], checkout_session_id="sim_1")
    half.status = OrderStatus.DRAFT_IN_PROGRESS
    order("60.00", "paid", [40, 20], age=40)
    unpaid = order("75.00", "unpaid")
    unpaid.status = OrderStatus.ORDER_RECEIVED
    lapsed = order("999.00", "unpaid", expires_at=now - timedelta(days=1))
    lapsed.status = OrderStatus.ORDER_RECEIVED
    task = make_assignment(db, worker, half, status=AssignmentStatus.IN_PROGRESS)
    task.estimated_pay = Decimal("45.00")
    for amount, state in ((30, PayrollStatus.PAYABLE), (8, PayrollStatus.DISPUTED)):
        db.add(PayrollRecord(order_id=make_order(db).id, worker_id=worker.id, role=AssignmentRole.TRANSCRIBER,
                             base_amount=amount, surcharge_amount=0, share_pct=Decimal(100), calculated_amount=amount, status=state))
    db.commit()
    pushed = client.post("/api/v1/admin/wallets/push-payable", headers=token_for(admin), json={"worker_ids": [str(worker.id)]})
    assert pushed.status_code < 300, pushed.text
    sent = client.post("/api/v1/admin/wallets/payouts", headers=token_for(admin),
                       json={"worker_id": str(worker.id), "amount": "12", "note": "Ref 9"})
    assert sent.status_code < 300, sent.text

    everything = view()
    assert everything["clients"] == {
        "refunded": "0.00", "collected": "110.00", "test_payments": "50.00", "billed": "235.00", "billed_collected": "110.00",
        "due_now": "37.50", "due_later": "87.50", "awaiting": "125.00",
    }

    def usd(amount):
        return [{"currency": "USD", "amount": amount}]

    assert everything["workers"] == {"paid": usd("12.00"), "owed": usd("18.00"), "in_progress": usd("53.00")}
    assert everything["net"] == "98.00"
    assert [p["part"] for p in everything["payments"]] == ["First half", "Second half", "First half"]
    assert [p["test"] for p in everything["payments"]] == [True, False, False]
    assert everything["payouts"][0]["note"] == "Ref 9" and everything["payouts"][0]["amount"] == "12.00"
    assert {row["reference"] for row in everything["awaiting"]} == {half.reference, unpaid.reference}

    for period, collected in (({"window": "7d"}, "50.00"), ({"start": str(now.date() - timedelta(days=30))}, "80.00")):
        data = view(**period)
        assert data["clients"]["collected"] == collected
        assert sum(Decimal(day["received"]) for day in data["timeline"]) == Decimal(collected)
        # What workers are owed is a balance as of now, whatever the period.
        assert data["workers"]["owed"] == usd("18.00")
    for role in (UserRole.CLIENT, UserRole.TRANSCRIBER):
        refused = client.get("/api/v1/admin/finance", headers=token_for(make_worker(db, role=role)))
        assert refused.status_code == 403
