"""Rolling overview periods use exact elapsed hours across local midnight and DST."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models.enums import AssignmentStatus, UserRole
from app.models.production import PaymentEvent, Quote
from app.services import operations
from tests.conftest import make_assignment, make_order, make_worker, token_for


def test_rolling_periods_filter_all_figures_at_exact_boundaries(client, db, monkeypatch):
    now = datetime(2026, 11, 2, 12, tzinfo=UTC)  # The preceding week includes the Chicago DST change.

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz) if tz else now.replace(tzinfo=None)

    monkeypatch.setattr(operations, "datetime", Clock)
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    ages = [timedelta(), timedelta(hours=24, seconds=-1), timedelta(hours=24), timedelta(hours=24, seconds=1),
            timedelta(hours=168, seconds=-1), timedelta(hours=168), timedelta(hours=168, seconds=1), timedelta(hours=-1)]
    for i, age in enumerate(ages):
        moment = now - age
        order = make_order(db)
        order.created_at = moment
        quote = Quote(order_id=order.id, amount=Decimal("10.00"), breakdown={}, expires_at=now + timedelta(days=1), payment_status="paid")
        db.add(quote); db.flush()
        order.accepted_quote_id = quote.id
        db.add(PaymentEvent(provider_id=f"rolling-{i}", quote_id=quote.id, created_at=moment))
        task = make_assignment(db, worker, order, status=AssignmentStatus.COMPLETED)
        task.accepted_at = task.completed_at = moment
    db.commit()

    for window, expected in [("24h", 3), ("7d", 6)]:
        for zone in ["UTC", "America/Chicago", "Africa/Nairobi"]:
            response = client.get(f"/api/v1/admin/overview?window={window}&tz={zone}", headers=token_for(admin))
            assert response.status_code == 200, response.text
            body = response.json()
            assert body["kpis"]["orders"] == body["kpis"]["transcriptions_completed"] == expected
            assert body["kpis"]["received"] == f"{expected * 10}.00"
            assert sum(row["orders"] for row in body["timeline"]) == expected
            assert sum(row["started"] for row in body["timeline"]) == expected
            assert sum(row["completed"] for row in body["timeline"]) == expected
            assert body["timeline"][-1]["received_total"] == body["kpis"]["received"]

    assert client.get("/api/v1/admin/overview?window=24h&start=2026-11-01", headers=token_for(admin)).status_code == 400
    assert client.get("/api/v1/admin/overview?window=invalid", headers=token_for(admin)).status_code == 422
