"""Admin task details are read-only, role-protected, and expose only scanned audio."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, func, select

from app.models import AuditLog, MediaFile
from app.models.enums import AssignmentRole, AssignmentStatus, MediaKind, ScanStatus, UserRole
from app.models.production import Quote
from app.services import transcripts
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for


def test_task_details_show_audio_and_transcript_without_starting_work(client, db, monkeypatch):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    task = make_assignment(db, worker, order, status=AssignmentStatus.OFFERED)
    db.execute(delete(MediaFile).where(MediaFile.order_id == order.id))
    segments = make_segments(db, order, [("First line", None), ("Second line", None)])
    clean = MediaFile(order_id=order.id, r2_key="recordings/clean.wav", kind=MediaKind.ORIGINAL,
                      mime_type="audio/wav", size_bytes=100, duration_seconds=10, checksum="clean", scan_status=ScanStatus.CLEAN)
    pending = MediaFile(order_id=order.id, r2_key="quarantine/pending.wav", kind=MediaKind.ORIGINAL,
                        mime_type="audio/wav", size_bytes=100, checksum="", version=2, scan_status=ScanStatus.PENDING)
    db.add_all([clean, pending])
    db.commit()
    monkeypatch.setattr(transcripts, "presign_download", lambda key: f"https://storage.example/{key}")
    response = client.get(f"/api/v1/admin/tasks/{task.id}/details", headers=token_for(admin))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["task"]["id"] == str(task.id)
    assert [row["text"] for row in result["segments"]] == ["First line", "Second line"]
    assert result["segments"][0]["speaker"] == "THE COURT"
    recordings = {row["id"]: row for row in result["media"]["recordings"]}
    assert recordings[str(clean.id)]["url"] == "https://storage.example/recordings/clean.wav"
    assert recordings[str(pending.id)]["url"] is None
    db.refresh(task)
    assert task.status == AssignmentStatus.OFFERED and task.accepted_at is None
    assert [row.text for row in segments] == ["First line", "Second line"]


def test_task_details_require_admin_and_handle_empty_work(client, db):
    admin, worker, customer = make_worker(db, role=UserRole.ADMIN), make_worker(db), make_worker(db, role=UserRole.CLIENT)
    task = make_assignment(db, worker, make_order(db), status=AssignmentStatus.OFFERED)
    db.execute(delete(MediaFile).where(MediaFile.order_id == task.order_id))
    db.commit()
    path = f"/api/v1/admin/tasks/{task.id}/details"
    for user in [worker, customer]:
        assert client.get(path, headers=token_for(user)).status_code == 403
    result = client.get(path, headers=token_for(admin))
    assert result.status_code == 200
    assert result.json()["segments"] == [] and not result.json()["media"]["available"]
    assert client.get(f"/api/v1/admin/tasks/{uuid.uuid4()}/details", headers=token_for(admin)).status_code == 404


def test_task_details_margin_recalculates_from_client_price_and_this_worker_pay(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    task = make_assignment(db, worker, order)
    task.estimated_pay = Decimal("6.00")
    other = make_assignment(db, make_worker(db), order, role=AssignmentRole.PROOFREADER)
    other.estimated_pay = Decimal("9.00")
    quote = Quote(order_id=order.id, amount=Decimal("75.00"), currency="USD", payment_status="paid",
                  breakdown={"reviewed": True}, expires_at=datetime.now(UTC) + timedelta(days=1))
    db.add(quote)
    db.flush()
    order.accepted_quote_id = quote.id
    db.commit()
    path = f"/api/v1/admin/tasks/{task.id}/details"
    before = client.get(path, headers=token_for(admin)).json()["task"]
    assert before["margin"]["amount"] == "69.00"
    audit_count = db.scalar(select(func.count(AuditLog.id)))
    summary = client.get(f"/api/v1/admin/tasks/{task.id}/summary", headers=token_for(admin))
    assert summary.status_code == 200 and summary.json()["margin"]["amount"] == "69.00"
    assert "media" not in summary.json()
    assert db.scalar(select(func.count(AuditLog.id))) == audit_count
    assert client.get(f"/api/v1/admin/tasks/{task.id}/summary", headers=token_for(worker)).status_code == 403
    task.estimated_pay = Decimal("6.02")
    quote.amount = Decimal("75.01")
    db.commit()
    after = client.get(path, headers=token_for(admin)).json()["task"]
    assert after["margin"]["amount"] == "68.99"
    assert client.get(f"/api/v1/admin/tasks/{task.id}/summary", headers=token_for(admin)).json()["margin"]["amount"] == "68.99"
    task.pay_currency = "KES"
    db.commit()
    assert client.get(path, headers=token_for(admin)).json()["task"]["margin"] is None
