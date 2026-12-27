from sqlalchemy import select

from app.models import AuditLog, User, WorkerProfile
from app.models.enums import UserRole
from app.security.auth import email_proof

from .conftest import make_worker, token_for

NEW_WORKER = {
    "email": "New.Worker@Example.org",
    "full_name": "New Worker",
    "username": "newworker",
    "role": "transcriber",
    "temporary_password": "temp-pass-123",
    "send_invite": False,
}


def test_admin_can_create_worker_and_admin(client, db):
    """Admins may create workers and other admins; invite/role assignment lives on Users & Roles."""
    admin = make_worker(db, role=UserRole.ADMIN)
    assert client.get("/api/v1/admin/users", headers=token_for(admin)).status_code == 200
    assert client.post("/api/v1/admin/users", json=NEW_WORKER, headers=token_for(admin)).status_code == 201
    new_admin = {**NEW_WORKER, "email": "a2@example.org", "username": "admin2", "role": "admin"}
    assert client.post("/api/v1/admin/users", json=new_admin, headers=token_for(admin)).status_code == 201


def test_workers_cannot_manage_users(client, db):
    worker = make_worker(db)
    assert client.get("/api/v1/admin/users", headers=token_for(worker)).status_code == 403


def test_super_admin_creates_worker_with_unverified_profile(client, db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    r = client.post("/api/v1/admin/users", json=NEW_WORKER, headers=token_for(boss))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["email"] == "new.worker@example.org" and body["role"] == "transcriber" and body["mfa_enabled"]
    assert body.get("must_change_password") is True
    user = db.scalar(select(User).where(User.email == "new.worker@example.org"))
    assert user.password_hash and "temp-pass-123" not in user.password_hash
    assert db.get(WorkerProfile, user.id).verification_status.value == "pending"
    assert db.scalar(select(AuditLog).where(AuditLog.action == "user.created"))

    dup = client.post("/api/v1/admin/users", json=NEW_WORKER, headers=token_for(boss))
    assert dup.status_code == 409


def test_only_super_admin_can_grant_super_admin_role(client, db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    admin = make_worker(db, role=UserRole.ADMIN)
    denied = client.post("/api/v1/admin/users", json={**NEW_WORKER, "role": "super_admin"}, headers=token_for(admin))
    assert denied.status_code == 403
    r = client.post("/api/v1/admin/users", json={**NEW_WORKER, "role": "super_admin"}, headers=token_for(boss))
    assert r.status_code == 201 and r.json()["role"] == "super_admin"
    target = make_worker(db)
    path = f"/api/v1/admin/users/{target.id}"
    assert client.patch(path, json={"role": "super_admin"}, headers=token_for(admin)).status_code == 403
    promoted = client.patch(path, json={"role": "super_admin"}, headers=token_for(boss))
    assert promoted.status_code == 200 and promoted.json()["role"] == "super_admin"


def test_role_and_status_changes(client, db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    target = make_worker(db)
    r = client.patch(
        f"/api/v1/admin/users/{target.id}",
        json={"role": "proofreader", "status": "suspended"},
        headers=token_for(boss),
    )
    assert r.status_code == 200 and r.json()["role"] == "proofreader" and r.json()["status"] == "suspended"
    assert client.get("/api/v1/worker/overview", headers=token_for(target)).status_code == 403
    assert (
        client.patch(f"/api/v1/admin/users/{boss.id}", json={"status": "suspended"}, headers=token_for(boss)).status_code
        == 403
    )


def test_pending_register_then_approve(client, db):
    r = client.post(
        "/api/v1/public/register",
        json={
            "email": "pending@example.org",
            "password": "password123",
            "full_name": "Pending User",
            "username": "pendingu",
            "role": "transcriber",
            "email_proof": email_proof.issue("pending@example.org"),
        },
    )
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert client.post(
        "/api/v1/public/login", json={"email": "pending@example.org", "password": "password123"}
    ).status_code == 403

    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    user = db.scalar(select(User).where(User.email == "pending@example.org"))
    approved = client.post(
        f"/api/v1/admin/users/{user.id}/approve",
        json={"role": "transcriber"},
        headers=token_for(boss),
    )
    assert approved.status_code == 200 and approved.json()["status"] == "active"
    # Approved staff get past the password and are asked for the emailed code.
    login = client.post("/api/v1/public/login", json={"email": "pending@example.org", "password": "password123"})
    assert login.status_code == 401 and login.json()["code"] == "MFA_REQUIRED"
