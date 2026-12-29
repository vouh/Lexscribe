"""Issues and handovers reach the people who have to act on them."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select

from app.models import CertifierCredential, DeliveryVersion, Notification, OrderControl
from app.models.enums import UserRole
from app.services import certification, stages
from tests.conftest import make_order, make_worker, token_for


def _told(db, user):
    return [n.kind for n in db.scalars(select(Notification).where(Notification.user_id == user.id))]


def test_new_issue_tells_managers_and_the_decision_tells_the_person(client, db):
    boss, expert = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    body = {"kind": "incident", "title": "Player stops", "description": "The recording stops halfway through."}
    issue = client.post("/api/v1/issues", json=body, headers=token_for(expert)).json()
    assert _told(db, boss) == ["operational_alert"] and _told(db, expert) == []
    path, head = f"/api/v1/admin/issues/{issue['id']}", token_for(boss)
    done = {"status": "resolved", "outcome": "resolved", "decision": "The recording was replaced."}
    assert client.patch(path, json=done, headers=head).status_code == 200
    assert client.patch(path, json=done, headers=head).status_code == 200  # Saving twice tells them once.
    row = db.scalar(select(Notification).where(Notification.user_id == expert.id))
    assert (row.kind, row.href) == ("issue_updated", "/worker/issues") and _told(db, expert) == ["issue_updated"]


def test_handover_tells_the_next_person(client, db):
    boss, expert = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    body = {"recipient_id": str(expert.id), "open_work": ["Smith hearing"], "risks": "Due tonight"}
    assert client.post("/api/v1/handovers", json=body, headers=token_for(boss)).status_code == 200
    assert _told(db, expert) == ["handover_received"]


def test_transcript_formats_need_case_file_access(client, db):
    from app.security.case_files import protected

    assert protected("/api/v1/admin/orders/1/format") and protected("/api/v1/admin/orders/1/format/preview")
    assert not protected("/api/v1/admin/finance")


def test_a_corrected_transcript_asks_the_client_again(db):
    boss, order = make_worker(db, role=UserRole.SUPER_ADMIN), make_order(db)
    db.add(OrderControl(order_id=order.id, delivery_response="disputed", responded_at=datetime.now(UTC)))
    db.add(DeliveryVersion(order_id=order.id, version=2, source_hash="new", snapshot={}, artifacts={}, approved_by=boss.id))
    db.commit()
    assert stages._mark_pushed(db, order)
    assert db.get(OrderControl, order.id).delivery_response is None


def test_revoked_credential_no_longer_counts(client, db):
    boss, expert = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    row = CertifierCredential(worker_id=expert.id, kind="federal", number="F-1", evidence="Checked register", verified=True,
                              verified_by=boss.id, expires_on=date.today() + timedelta(days=90))  # fmt: skip
    db.add(row)
    db.commit()
    assert len(certification.credentials(db, expert.id)) == 1
    assert client.post(f"/api/v1/admin/certification/credentials/{row.id}/revoke", headers=token_for(boss)).status_code == 200
    assert certification.credentials(db, expert.id) == []


def test_a_refused_correction_lets_the_client_answer_again(client, db):
    from app.models import RevisionRequest
    from app.models.enums import OrderStatus

    boss, order = make_worker(db, role=UserRole.SUPER_ADMIN), make_order(db, status=OrderStatus.DELIVERED)
    version = DeliveryVersion(order_id=order.id, version=1, source_hash="h", snapshot={}, artifacts={}, approved_by=boss.id)
    db.add_all([OrderControl(order_id=order.id, delivery_response="disputed"), version])
    db.flush()
    revision = RevisionRequest(order_id=order.id, delivery_id=version.id, requested_by=order.client_id, reason="Wrong name")
    db.add(revision)
    db.commit()
    body = {"approve": False, "notes": "The name matches the recording."}
    answer = client.post(f"/api/v1/admin/revisions/{revision.id}/decide", json=body, headers=token_for(boss))
    assert answer.status_code == 200, answer.text
    assert db.get(OrderControl, order.id).delivery_response is None
