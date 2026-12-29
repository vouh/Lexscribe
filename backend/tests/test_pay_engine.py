"""Worker pay always adds up, whatever order things happen in."""

import random
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models import PayrollRecord
from app.models.enums import AssignmentRole, AssignmentStatus, PayrollStatus, UserRole
from app.services import pay_engine, wallets
from tests.conftest import make_assignment, make_order, make_worker, token_for

URL = "/api/v1/admin"


def add_job(db, worker, amount, status=PayrollStatus.HELD, days=7):
    job = PayrollRecord(
        order_id=make_order(db).id, worker_id=worker.id, role=AssignmentRole.TRANSCRIBER, currency="USD", base_amount=amount,
        surcharge_amount=0, share_pct=0, calculated_amount=amount, retained_amount=pay_engine.retention(amount),
        retention_release_at=datetime.now(UTC) + timedelta(days=days), status=status,
    )  # fmt: skip
    db.add(job)
    db.commit()
    return job


def test_a_job_is_followed_from_hold_to_payment(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    head = token_for(admin)
    job = add_job(db, worker, Decimal("33.33"))

    def row():
        return next(r for r in client.get(f"{URL}/worker-pay", headers=head).json()["workers"] if r["worker_id"] == str(worker.id))

    def money(*names):
        now = row()
        assert now["adds_up"]
        return [now[name] for name in names]

    def push():
        response = client.post(f"{URL}/wallets/push-payable", json={}, headers=head)
        assert response.status_code == 200 and not response.json()["errors"], response.text
        return response.json()["credited"]

    nobody = client.post(f"{URL}/wallets/push-payable", json={"worker_ids": []}, headers=head)
    assert nobody.json()["credited"] == 0
    names = ("ready", "held", "disputed", "balance", "paid", "owed")
    assert money(*names) == ["31.66", "1.67", "0.00", "0.00", "0.00", "33.33"]
    assert push() == 1 and push() == 0  # the 95% can be paid straight away, once
    assert money(*names) == ["0.00", "1.67", "0.00", "31.66", "0.00", "33.33"]
    sent = client.post(f"{URL}/wallets/payouts", json={"worker_id": str(worker.id), "amount": "31.66"}, headers=head)
    assert sent.status_code == 200
    # A revision blocks only what is not on the balance yet; what was sent still counts as sent.
    job.status = PayrollStatus.DISPUTED
    db.commit()
    assert money(*names) == ["0.00", "0.00", "1.67", "0.00", "31.66", "0.00"]
    assert client.get(f"{URL}/finance", headers=head).json()["workers"]["in_progress"] == [{"currency": "USD", "amount": "1.67"}]
    job.status, job.retention_release_at = PayrollStatus.HELD, datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert money(*names) == ["1.67", "0.00", "0.00", "0.00", "31.66", "1.67"]
    assert push() == 1
    assert money(*names) == ["0.00", "0.00", "0.00", "1.67", "31.66", "1.67"]
    db.refresh(job)
    assert job.status == PayrollStatus.PAID
    details = client.get(f"{URL}/worker-pay/{worker.id}", headers=head).json()
    assert details["ledger"][0]["balance"] == "1.67" and len(details["jobs"]) == 1
    mine = client.get("/api/v1/worker/earnings", headers=token_for(worker)).json()["summary"]
    assert (mine["total_paid_out"], mine["pending_payout"], mine["paid"]) == (31.66, 1.67, 33.33)


def test_amounts_need_whole_cents_and_the_right_permission(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    for path in ("payouts", "adjustments"):
        body = {"worker_id": str(worker.id), "amount": "0.001"}
        assert client.post(f"{URL}/wallets/{path}", json=body, headers=token_for(admin)).status_code == 422
    for path in ("worker-pay", f"worker-pay/{worker.id}"):
        assert client.get(f"{URL}/{path}", headers=token_for(worker)).status_code == 403


def test_random_histories_always_add_up(db):
    rng = random.Random(7)
    admin = make_worker(db, role=UserRole.ADMIN)
    people = [make_worker(db) for _ in range(3)]
    make_assignment(db, people[0], make_order(db), status=AssignmentStatus.IN_PROGRESS)
    jobs, agreed, corrected, sent = [], Decimal(0), Decimal(0), Decimal(0)
    for _ in range(120):
        worker, step = rng.choice(people), rng.randrange(6)
        cents = Decimal(rng.randint(1, 20000)) / 100
        if step == 0:
            jobs.append(add_job(db, worker, cents, days=rng.choice([-1, 7])))
            agreed += cents
        elif step == 1 and jobs:
            job = rng.choice(jobs)
            if job.status != PayrollStatus.PAID:
                job.status = rng.choice([PayrollStatus.DISPUTED, PayrollStatus.HELD])
                db.commit()
        elif step == 2:
            assert not wallets.push_payable(db, admin=admin)["errors"]
        elif step == 3:
            wallets.release_retention(db, admin)
        elif step == 4:
            wallets.adjust(db, admin=admin, worker_id=worker.id, amount=cents)
            corrected += cents
        else:
            balance = Decimal(str(wallets.get_or_create_wallet(db, worker.id).balance))
            if balance > 0:
                part = min(balance, cents)
                wallets.record_payout(db, admin=admin, worker_id=worker.id, amount=part)
                sent += part
        found = pay_engine.accounts(db)
        assert all(account.adds_up for account in found.values())
        assert sum(a.earned + a.disputed for a in found.values()) == agreed
        assert sum(a.paid for a in found.values()) == sent
        assert sum(a.owed + a.disputed for a in found.values()) == agreed + corrected - sent
        report = pay_engine.overview(db)
        for total in report["totals"]:
            same = [r for r in report["workers"] if r["currency"] == total["currency"]]
            assert Decimal(total["owed"]) == sum(Decimal(r["owed"]) for r in same)
