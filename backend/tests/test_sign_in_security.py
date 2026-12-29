"""Password guessing limits, sessions that end with the password, the public-site rules and Google sign-in."""

from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import jwt
import pytest

from app.core.config import get_settings
from app.models import User
from app.models.enums import UserRole, UserStatus
from app.security.auth import attempts, google, otp
from app.security.auth.passwords import hash_password

API = "/api/v1/public"


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_oauth_client_id", "client-id")
    monkeypatch.setattr(s, "google_oauth_client_secret", "client-secret")
    monkeypatch.setattr(otp, "_store", lambda: otp._memory)
    monkeypatch.setattr(otp.secrets, "randbelow", lambda _: 123456)
    monkeypatch.setattr(otp, "send_email", lambda **_: {"status": "sent"})
    otp._memory._data.clear()
    return s


def person(db, email="cat@gmail.com", role=UserRole.CLIENT, status=UserStatus.ACTIVE, **more) -> User:
    name = email.split("@")[0]
    user = User(email=email, full_name=name.title(), username=name, role=role, status=status,
                auth_provider_id=f"local:{email}", password_hash=hash_password("password123"),
                mfa_enabled=role != UserRole.CLIENT, **more)  # fmt: skip
    db.add(user)
    db.commit()
    return user


def sign_in(client, email="cat@gmail.com", password="password123"):
    return client.post(f"{API}/login", json={"email": email, "password": password})


# Passwords


def test_guessing_a_password_is_stopped(client, db):
    person(db)
    for _ in range(attempts.PER_ACCOUNT_AND_ADDRESS):
        assert sign_in(client, password="wrong").status_code == 401
    blocked = sign_in(client)
    assert blocked.status_code == 429 and blocked.json()["code"] == "TOO_MANY_ATTEMPTS"
    # An unknown address is treated the same, so the answer never says who has an account.
    for _ in range(attempts.PER_ACCOUNT_AND_ADDRESS):
        assert sign_in(client, "nobody@gmail.com").status_code == 401
    assert sign_in(client, "nobody@gmail.com").status_code == 429


def test_the_right_password_clears_the_count(client, db):
    person(db)
    for _ in range(3):
        for _ in range(attempts.PER_ACCOUNT_AND_ADDRESS - 1):
            sign_in(client, password="wrong")
        assert sign_in(client).status_code == 200


def test_someone_elses_guesses_do_not_lock_the_owner_out():
    for _ in range(attempts.PER_ACCOUNT_AND_ADDRESS):
        attempts.start("cat@gmail.com", "6.6.6.6")
    with pytest.raises(attempts.TooManyAttempts):
        attempts.start("cat@gmail.com", "6.6.6.6")
    attempts.start("cat@gmail.com", "1.1.1.1")


def test_guesses_spread_over_many_addresses_are_stopped():
    for n in range(attempts.PER_ACCOUNT):
        attempts.start("cat@gmail.com", f"10.0.0.{n}")
    with pytest.raises(attempts.TooManyAttempts):
        attempts.start("cat@gmail.com", "10.0.1.1")


def test_a_new_password_signs_out_the_other_devices(client, db):
    person(db)
    old = sign_in(client).cookies["ls_session"]
    client.cookies.set("ls_session", old)
    changed = client.post(f"{API}/change-password", json={"current_password": "password123", "new_password": "password456"})
    new = changed.cookies["ls_session"]
    status = lambda token: client.get(f"{API}/session", headers={"Authorization": f"Bearer {token}"}).status_code
    assert (status(old), status(new)) == (401, 200)


# A public site


def test_a_public_site_in_development_mode_is_not_treated_as_local(client, db, settings, monkeypatch, caplog):
    person(db)
    assert "secure" not in sign_in(client).headers["set-cookie"].lower()
    monkeypatch.setattr(settings, "app_base_url", "https://example.com")
    assert "; secure" in sign_in(client).headers["set-cookie"].lower()
    monkeypatch.setattr(otp, "send_email", lambda **_: {"status": "failed"})
    assert otp.issue_otp(email="cat@gmail.com", scope="mfa-login")["ok"] is False
    assert "123456" not in caplog.text


def test_password_sign_in_works_in_production_mode(client, db, settings, monkeypatch):
    person(db)
    monkeypatch.setattr(settings, "environment", "production")
    token = sign_in(client).cookies["ls_session"]
    assert client.get(f"{API}/session", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    monkeypatch.setattr(settings, "jwt_secret", "short")
    assert sign_in(client).json()["code"] == "JWT_SECRET_MISSING"


# Google


@pytest.fixture
def with_google(client, settings, monkeypatch):
    """Go to Google and come back. Keyword arguments change what Google says."""

    def run(state=None, **says):
        query = parse_qs(urlsplit(client.post(f"{API}/google/start").json()["url"]).query)
        sent = {}

        class Answer:
            status_code = 200

            def json(self):
                claims = {"iss": "https://accounts.google.com", "aud": "client-id", "sub": "g-1", "email": "Cat@gmail.com",
                          "email_verified": True, "name": "Cat Test", "nonce": query["nonce"][0],
                          "exp": datetime.now(UTC) + timedelta(minutes=5), **says}  # fmt: skip
                return {"id_token": jwt.encode(claims, "x" * 32, algorithm="HS256")}

        monkeypatch.setattr(google.httpx, "post", lambda url, data, timeout: sent.update(data) or Answer())
        answer = client.post(f"{API}/google/finish", json={"code": "abc", "state": state or query["state"][0]})
        if sent:
            assert query["code_challenge_method"] == ["S256"] and sent["code_verifier"] not in str(query)
        return answer

    return run


def test_a_client_signs_in_with_google(client, db, with_google):
    user = person(db)
    answer = with_google().json()
    assert answer["status"] == "signed_in" and answer["session"]["email"] == "cat@gmail.com"
    assert client.get(f"{API}/session").status_code == 200
    assert db.get(User, user.id).google_id == "g-1"
    # The password still works, and another Google account cannot take over.
    assert sign_in(client).status_code == 200
    assert with_google(sub="g-2").json()["code"] == "GOOGLE_MISMATCH"


def test_staff_still_enter_the_emailed_code(client, db, with_google):
    user = person(db, role=UserRole.TRANSCRIBER)
    assert with_google().json() == {"status": "code_required", "session": None, "email": "cat@gmail.com", "full_name": None, "email_proof": None}
    assert client.get(f"{API}/session").status_code == 401 and user.google_id is None
    assert client.post(f"{API}/google/code", json={"code": "000000"}).json()["code"] == "MFA_INVALID"
    assert client.post(f"{API}/google/code", json={"code": "123456"}).json()["status"] == "signed_in"
    assert client.get(f"{API}/session").status_code == 200


def test_an_address_google_does_not_run_needs_a_code_the_first_time(client, db, with_google):
    person(db, email="cat@firm.com")
    assert with_google(email="cat@firm.com").json()["status"] == "code_required"
    assert client.post(f"{API}/google/code", json={"code": "123456"}).json()["status"] == "signed_in"
    assert with_google(email="cat@firm.com").json()["status"] == "signed_in"


def test_google_does_not_skip_approval(client, db, with_google):
    person(db, status=UserStatus.PENDING)
    assert with_google().json()["code"] == "ACCOUNT_PENDING"
    assert client.get(f"{API}/session").status_code == 401


def test_a_new_person_can_sign_up_without_the_emailed_code(client, db, with_google):
    answer = with_google().json()
    assert (answer["status"], answer["full_name"]) == ("no_account", "Cat Test")
    body = {"email": answer["email"], "password": "password123", "full_name": "Cat Test", "username": "cat", "email_proof": answer["email_proof"]}
    assert client.post(f"{API}/register", json=body).json()["status"] == "pending"
    assert with_google(email="new@firm.com").json()["email_proof"] is None


@pytest.mark.parametrize("says", [{"aud": "someone-else"}, {"iss": "https://evil.example"}, {"nonce": "old"}, {"email_verified": False},
                                  {"exp": datetime(2020, 1, 1, tzinfo=UTC)}])  # fmt: skip
def test_a_wrong_answer_from_google_is_refused(client, db, with_google, says):
    person(db)
    assert with_google(**says).status_code == 401
    assert client.get(f"{API}/session").status_code == 401


def test_a_sign_in_started_elsewhere_is_refused(client, db, with_google):
    person(db)
    assert with_google(state="made-up").json()["code"] == "GOOGLE_EXPIRED"
    client.cookies.clear()
    assert client.post(f"{API}/google/finish", json={"code": "abc", "state": "x"}).json()["code"] == "GOOGLE_EXPIRED"
    assert client.post(f"{API}/google/code", json={"code": "123456"}).json()["code"] == "GOOGLE_EXPIRED"


def test_our_own_notes_are_never_a_session(client, db, settings):
    person(db)
    client.post(f"{API}/google/start")
    note = client.cookies.get("ls_google")
    assert note and client.get(f"{API}/session", headers={"Authorization": f"Bearer {note}"}).status_code == 401


def test_the_button_hides_until_google_is_set_up(client, settings, monkeypatch):
    assert client.get(f"{API}/sign-in-options").json() == {"google": True}
    monkeypatch.setattr(settings, "google_oauth_client_secret", "")
    assert client.get(f"{API}/sign-in-options").json() == {"google": False}
    assert client.post(f"{API}/google/start").json()["code"] == "GOOGLE_NOT_CONFIGURED"
