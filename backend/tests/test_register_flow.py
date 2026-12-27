"""Multi-step sign-up: email → emailed code → details → password (account pending approval)."""

import pytest

from app.security.auth import otp

from .conftest import make_worker

EMAIL = "New.Client@Example.org"
DETAILS = {"password": "password123", "full_name": "New Client", "username": "newclient", "role": "client"}


@pytest.fixture(autouse=True)
def fixed_code(monkeypatch):
    # Pin the generated code and skip real email delivery.
    monkeypatch.setattr(otp.secrets, "randbelow", lambda _: 123456)
    monkeypatch.setattr(otp, "send_email", lambda **_: {"status": "sent"})
    otp._memory._data.clear()


def test_full_signup_flow(client):
    assert client.post("/api/v1/public/register/start", json={"email": EMAIL}).status_code == 200
    bad = client.post("/api/v1/public/register/verify", json={"email": EMAIL, "code": "000000"})
    assert bad.status_code == 400
    ok = client.post("/api/v1/public/register/verify", json={"email": EMAIL, "code": "123456"})
    assert ok.status_code == 200
    proof = ok.json()["email_proof"]
    # The code is single use.
    assert client.post("/api/v1/public/register/verify", json={"email": EMAIL, "code": "123456"}).status_code == 400

    r = client.post("/api/v1/public/register", json={"email": EMAIL, **DETAILS, "email_proof": proof})
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending"


def test_register_requires_verified_email(client):
    r = client.post("/api/v1/public/register", json={"email": EMAIL, **DETAILS, "email_proof": "not-a-real-proof"})
    assert r.status_code == 400 and r.json()["code"] == "EMAIL_NOT_VERIFIED"


def test_proof_is_bound_to_one_email(client):
    client.post("/api/v1/public/register/start", json={"email": EMAIL})
    proof = client.post("/api/v1/public/register/verify", json={"email": EMAIL, "code": "123456"}).json()["email_proof"]
    r = client.post(
        "/api/v1/public/register", json={"email": "someone.else@example.org", **DETAILS, "email_proof": proof}
    )
    assert r.status_code == 400


def test_start_rejects_existing_account(client, db):
    existing = make_worker(db)
    r = client.post("/api/v1/public/register/start", json={"email": existing.email})
    assert r.status_code == 409


def _proof(client, email):
    client.post("/api/v1/public/register/start", json={"email": email})
    return client.post("/api/v1/public/register/verify", json={"email": email, "code": "123456"}).json()["email_proof"]


def test_usernames_are_unique_whatever_the_capitals(client, db):
    taken = make_worker(db).username
    db.commit()
    body = {"email": EMAIL, "email_proof": _proof(client, EMAIL)}
    check = "/api/v1/public/register/username"
    assert client.post(check, json={**body, "username": taken.upper()}).json()["code"] == "USERNAME_TAKEN"
    assert client.post(check, json={**body, "username": "someone.new"}).status_code == 200
    assert client.post(check, json={**body, "username": "x1", "email_proof": "not-a-real-proof"}).status_code == 400
    r = client.post("/api/v1/public/register", json={**DETAILS, **body, "username": taken.upper()})
    assert r.status_code == 409 and r.json()["code"] == "USERNAME_TAKEN"
    missing = {k: v for k, v in DETAILS.items() if k != "username"}
    assert client.post("/api/v1/public/register", json={**missing, **body}).status_code == 422


def test_database_refuses_a_username_taken_at_the_same_moment(client, db, monkeypatch):
    from app.repositories import users as users_repo

    taken = make_worker(db).username
    db.commit()
    proof = _proof(client, EMAIL)
    monkeypatch.setattr(users_repo, "by_username", lambda *_: None)  # both people passed the check
    r = client.post("/api/v1/public/register", json={"email": EMAIL, **DETAILS, "username": taken.upper(), "email_proof": proof})
    assert r.status_code == 409 and r.json()["code"] == "USERNAME_TAKEN"
