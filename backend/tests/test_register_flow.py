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
