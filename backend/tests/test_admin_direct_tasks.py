import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import MediaFile, Notification, Order, User
from app.models.enums import MediaKind, ScanStatus, UserRole, UserStatus
from app.models.production import OrderIntake
from app.services import uploads
from tests.conftest import full_access, make_worker, token_for


def make_user(db, role, name):
    key = uuid.uuid4().hex
    user = User(
        role=role, email=f"{key}@example.com", full_name=name, username=key,
        auth_provider_id=key, mfa_enabled=True, status=UserStatus.ACTIVE,
        access_role_id=full_access(db).id if role == UserRole.ADMIN else None,
    )
    db.add(user)
    db.commit()
    return user


def test_admin_creates_task_with_private_client_upload_and_details(client, db, monkeypatch):
    admin = make_user(db, UserRole.ADMIN, "Administrator")
    customer = make_user(db, UserRole.CLIENT, "Private Client Identity")
    worker = make_worker(db)
    ah, wh, ch = token_for(admin), token_for(worker), token_for(customer)

    def initiate(db, user, order, body):
        media = MediaFile(
            order_id=order.id, r2_key=f"orders/{order.id}/quarantine/test.wav",
            kind=MediaKind.ORIGINAL, mime_type=body.mime_type, size_bytes=body.size_bytes,
            checksum="", scan_status=ScanStatus.PENDING,
        )
        db.add(media)
        db.commit()
        return {"id": str(media.id), "url": "https://storage.example/upload", "method": "PUT", "headers": {}}

    def complete(db, user, order, media_id):
        media = db.get(MediaFile, media_id)
        media.scan_status = ScanStatus.CLEAN
        media.duration_seconds = 125
        media.checksum = "abc"
        db.commit()
        return {"scan_status": "clean", "duration_seconds": 125}

    monkeypatch.setattr(uploads, "initiate", initiate)
    monkeypatch.setattr(uploads, "complete", complete)

    body = {
        "name": "Civil deposition excerpt",
        "client_id": str(customer.id),
        "transcript_type": "plain_verbatim",
        "proceeding_type": "non_court",
        "case_type": "civil",
        "verbatim_mode": "clean",
        "delivery_tier": "expedited",
        "timestamp_mode": "periodic",
        "timestamp_interval_seconds": 30,
        "contains_sensitive": True,
        "ai_authorized": True,
        "external_ai_authorized": False,
        "glossary": [{"term": "Nguyen", "expansion": "Witness", "category": "name"}],
    }
    assert client.post("/api/v1/admin/task-drafts", json=body, headers=wh).status_code == 403
    invalid = client.post("/api/v1/admin/task-drafts", json={**body, "client_id": str(worker.id)}, headers=ah)
    assert invalid.status_code == 400
    db.rollback()

    response = client.post("/api/v1/admin/task-drafts", json=body, headers=ah)
    assert response.status_code == 201, response.text
    oid = response.json()["id"]
    base = f"/api/v1/admin/task-drafts/{oid}"
    publish = {
        "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        "worker_id": str(worker.id), "estimated_pay": 45, "pay_currency": "USD",
    }
    assert client.post(f"{base}/publish", json=publish, headers=ah).status_code == 409
    assert client.get("/api/v1/client/orders", headers=ch).json() == []

    body["name"] = "Updated deposition excerpt"
    assert client.put(base, json=body, headers=ah).status_code == 200
    upload = client.post(f"{base}/uploads", headers=ah, json={
        "filename": "recording.wav", "mime_type": "audio/wav", "size_bytes": 100, "kind": "recording",
    })
    assert upload.status_code == 201, upload.text
    assert client.post(f"{base}/uploads/{upload.json()['id']}/complete", headers=ah).status_code == 200

    published = client.post(f"{base}/publish", json=publish, headers=ah)
    assert published.status_code == 201, published.text
    task_id = published.json()["id"]
    assert client.post(f"{base}/publish", json=publish, headers=ah).json()["id"] == task_id

    admin_task = client.get("/api/v1/admin/tasks", headers=ah).json()[0]
    assert admin_task["client_id"] == str(customer.id)
    assert admin_task["client_name"] == customer.full_name

    detail = client.get(f"/api/v1/worker/tasks/{task_id}", headers=wh)
    assert detail.status_code == 200, detail.text
    data = detail.json()
    assert data["order"]["matter_name"] == "Updated deposition excerpt"
    assert data["order"]["transcript_type"] == "plain_verbatim"
    assert data["order"]["verbatim_mode"] == "clean"
    assert data["order"]["delivery_tier"] == "expedited"
    assert data["order"]["timestamps_required"] is True
    assert data["audio_seconds"] == 125
    assert data["estimated_pay"] == 45
    assert data["contains_sensitive"] is True
    for response in (detail, client.get("/api/v1/worker/tasks", headers=wh)):
        assert customer.full_name not in response.text
        assert customer.email not in response.text
        assert str(customer.id) not in response.text

    glossary = client.get(f"/api/v1/worker/assignments/{task_id}/glossary", headers=wh)
    if glossary.status_code == 200:
        assert "Nguyen" in glossary.text
    admin_glossary = client.get(f"/api/v1/admin/tasks/orders/{oid}/glossary", headers=ah)
    assert [g["term"] for g in admin_glossary.json()] == ["Nguyen"]
    assert client.delete(base, headers=ah).status_code == 409

    draft = client.post("/api/v1/admin/task-drafts", json=body, headers=ah).json()["id"]
    assert client.delete(f"/api/v1/admin/task-drafts/{draft}", headers=ah).status_code == 200
    db.expire_all()
    assert db.get(Order, uuid.UUID(draft)) is None


@pytest.mark.parametrize("assign_to_admin", [False, True])
def test_company_task_is_assignable_without_a_client_and_stays_private(client, db, assign_to_admin):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    worker = admin if assign_to_admin else make_worker(db)
    customer = make_user(db, UserRole.CLIENT, "Unrelated client")
    ah, wh = token_for(admin), token_for(worker)
    body = {"name": "LexScribe internal work", "company_owned": True, "client_id": None,
            "transcript_type": "plain_verbatim", "verbatim_mode": "clean", "proceeding_type": "non_court"}
    made = client.post("/api/v1/admin/task-drafts", json=body, headers=ah)
    assert made.status_code == 201, made.text
    oid = uuid.UUID(made.json()["id"])
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == oid))
    assert record.details["company_owned"] is True
    assert db.get(Order, oid).commercial_gate_required is False
    updated = client.put(f"/api/v1/admin/task-drafts/{oid}", json={**body, "name": "Internal transcription"}, headers=ah)
    assert updated.status_code == 200, updated.text
    db.add(MediaFile(order_id=oid, r2_key=f"orders/{oid}/working/audio.wav", kind=MediaKind.ORIGINAL,
                     mime_type="audio/wav", size_bytes=100, duration_seconds=120, checksum="clean",
                     scan_status=ScanStatus.CLEAN))
    db.commit()
    published = client.post(f"/api/v1/admin/task-drafts/{oid}/publish", headers=ah, json={
        "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        "worker_id": str(worker.id), "estimated_pay": "45.00", "pay_currency": "USD",
    })
    assert published.status_code == 201, published.text
    task_id = published.json()["id"]
    listed = next(t for t in client.get("/api/v1/admin/tasks", headers=ah).json() if t["id"] == task_id)
    assert listed["client_name"] == "LexScribe" and listed["company_owned"] is True and listed["client_id"] is None
    assert task_id in {t["id"] for t in client.get("/api/v1/worker/tasks", headers=wh).json()}
    assert client.post(f"/api/v1/worker/assignments/{task_id}/accept", headers=wh).status_code == 200
    for user in [customer, admin]:
        assert str(oid) not in {o["id"] for o in client.get("/api/v1/client/orders", headers=token_for(user)).json()}
        assert client.get("/api/v1/client/deliveries", headers=token_for(user)).json() == []
    assert client.get(f"/api/v1/client/orders/{oid}", headers=token_for(customer)).status_code == 404
    assert client.post(f"/api/v1/admin/orders/{oid}/push", headers=ah).status_code == 409
    assert client.post(f"/api/v1/admin/orders/{oid}/quote", json={"amount": "80", "reason": "No client to invoice"}, headers=ah).status_code == 409
    options = client.get("/api/v1/admin/invoices/options", headers=ah).json()
    assert str(oid) not in {o["id"] for o in options["orders"]}
    assert not [n for n in db.scalars(select(Notification)) if n.href == f"/client/orders/{oid}"]


def test_task_owner_requires_exactly_one_client_or_company(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    customer = make_user(db, UserRole.CLIENT, "Client")
    for owner in [{}, {"company_owned": True, "client_id": str(customer.id)}]:
        result = client.post("/api/v1/admin/task-drafts", json={"name": "Invalid owner", **owner}, headers=token_for(admin))
        assert result.status_code == 422
