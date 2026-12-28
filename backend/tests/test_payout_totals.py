"""Workers see money really sent, and approved money still to be sent."""

from decimal import Decimal

from app.models import PayrollRecord
from app.models.enums import AssignmentRole, PayrollStatus, UserRole
from tests.conftest import make_order, make_worker, token_for


def test_total_paid_out_and_pending_payout(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)

    def totals():
        summary = client.get("/api/v1/worker/earnings", headers=token_for(worker)).json()["summaries"][0]
        return summary["total_paid_out"], summary["pending_payout"]

    def post(path, body):
        response = client.post("/api/v1" + path, json=body, headers=token_for(admin))
        assert response.status_code < 300, response.text

    assert totals() == (0, 0)
    for amount, retained, status in ((100, 0, PayrollStatus.PAYABLE), (40, 2, PayrollStatus.HELD), (70, 0, PayrollStatus.PENDING)):
        db.add(PayrollRecord(order_id=make_order(db).id, worker_id=worker.id, role=AssignmentRole.TRANSCRIBER,
                             base_amount=amount, surcharge_amount=0, share_pct=Decimal(100), calculated_amount=amount,
                             retained_amount=retained, status=status))
    db.commit()
    assert totals() == (0, 140)  # work that is not approved yet is left out
    post("/admin/wallets/push-payable", {"worker_ids": [str(worker.id)]})
    assert totals() == (0, 140)  # approving moves nothing to the worker
    post("/admin/wallets/payouts", {"worker_id": str(worker.id), "amount": "30", "note": "Ref 1"})
    assert totals() == (30, 110)
