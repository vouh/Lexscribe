"""Saved support conversations, ownership, forwarding and retry behavior."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.models import EmailOutbox, Notification, SupportMessage, SupportThread, User
from app.models.enums import UserRole
from app.services import email_outbox, notify
from tests.conftest import make_order, make_worker, token_for


@pytest.fixture(autouse=True)
def no_email_delivery(monkeypatch):
    # Tests never queue or send real email, regardless of local provider credentials.
    monkeypatch.setattr(get_settings(), "resend_api_key", "")
    monkeypatch.setattr(notify, "dispatch", lambda messages: None)


def request(client, user, method, path, body=None, status=200, *, as_member=False):
    if not as_member and user.role in (UserRole.ADMIN, UserRole.SUPER_ADMIN) and path.startswith("/support/threads/"):
        path = path.replace("/support/threads/", "/admin/support/", 1)
    result = client.request(method, "/api/v1" + path, headers=token_for(user), json=body)
    assert result.status_code == status, result.text
    return result.json()


def send(client, user, thread, text="Can you help?", request_id=None, status=200, *, as_member=False, audience=None):
    return request(client, user, "POST", f"/support/threads/{thread}/messages" + (f"?audience={audience}" if audience else ""),
                   {"body": text, "request_id": request_id or str(uuid.uuid4())}, status=status, as_member=as_member)


def test_client_worker_and_admin_saved_chat_with_forwarding(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db)
    order = make_order(db)
    customer = db.get(User, order.client_id)
    settings = request(client, admin, "PUT", "/admin/notification-settings",
                       {"emails": ["Support@business.org", "support@business.org", "manager@business.org"]})
    assert settings["emails"] == ["support@business.org", "manager@business.org"]
    for person in (worker, customer):
        thread = request(client, person, "POST", "/support/threads", {})
        assert "email" not in thread and "user_id" not in thread
        assert request(client, person, "POST", "/support/threads", {})["id"] == thread["id"]
        first = send(client, person, thread["id"], "Hello support")
        assert first["from_support"] is False
        conversation = request(client, admin, "GET", f"/support/threads/{thread['id']}")
        assert conversation["thread"]["unread"] == 1
        request(client, admin, "POST", f"/support/threads/{thread['id']}/read", {"message_id": first["id"]})
        assert request(client, admin, "GET", f"/support/threads/{thread['id']}")["thread"]["unread"] == 0
        reply = send(client, admin, thread["id"], "We can help.")
        assert reply["from_support"] is True
        mine = request(client, person, "GET", f"/support/threads/{thread['id']}")
        assert mine["thread"]["unread"] == 1
        assert [message["body"] for message in mine["messages"]] == ["Hello support", "We can help."]
        request(client, person, "POST", f"/support/threads/{thread['id']}/read", {"message_id": reply["id"]})
        assert request(client, person, "GET", f"/support/threads/{thread['id']}")["thread"]["unread"] == 0
        assert db.scalar(select(Notification).where(Notification.user_id == person.id, Notification.kind == "support_reply"))
    inbox = request(client, admin, "GET", "/admin/support")
    assert len(inbox["items"]) == 2
    outgoing = list(db.scalars(select(EmailOutbox)))
    assert len(outgoing) == 10  # Each incoming message -> two team emails; each reply -> owner + two team emails.
    assert sum(row.payload["to"] == customer.email for row in outgoing) == 1


def test_chat_is_private_and_admin_can_start_specific_member(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    one, other = make_worker(db), make_worker(db)
    thread = request(client, admin, "POST", "/support/threads", {"user_id": str(one.id)})["id"]
    message = send(client, admin, thread)
    request(client, other, "GET", f"/support/threads/{thread}", status=404)
    send(client, other, thread, status=404)
    request(client, other, "POST", f"/support/threads/{thread}/read", {"message_id": message["id"]}, status=404)
    request(client, other, "POST", "/support/threads", {"user_id": str(one.id)}, status=403)
    request(client, other, "GET", "/admin/support", status=403)
    request(client, other, "PUT", "/admin/notification-settings", {"emails": []}, status=403)
    request(client, other, "GET", "/admin/notification-settings", status=403)
    request(client, other, "POST", "/support/threads", {"audience": "client"}, status=403)
    request(client, other, "GET", f"/admin/support/{thread}", status=403)
    request(client, admin, "GET", f"/support/threads/{thread}?audience=worker", status=404, as_member=True)
    assert client.get(f"/api/v1/support/threads/{thread}").status_code == 401
    admin.mfa_enabled = False
    db.commit()
    request(client, admin, "GET", f"/support/threads/{thread}", status=403)


def test_retry_does_not_duplicate_messages_or_emails(client, db):
    member = make_worker(db)
    thread = request(client, member, "POST", "/support/threads", {})["id"]
    key = str(uuid.uuid4())
    first = send(client, member, thread, request_id=key)
    again = send(client, member, thread, request_id=key)
    assert first["id"] == again["id"]
    assert db.scalar(select(func.count()).select_from(SupportMessage)) == 1
    send(client, member, thread, text="Different content", request_id=key, status=409)
    send(client, member, thread, text="  ", status=422)
    send(client, member, thread, text="x" * 5001, status=422)


def test_super_admin_client_worker_views_and_own_admin_replies_are_isolated(client, db):
    viewer = make_worker(db, role=UserRole.SUPER_ADMIN)
    worker = request(client, viewer, "POST", "/support/threads", {"audience": "worker"})
    customer = request(client, viewer, "POST", "/support/threads", {"audience": "client"})
    assert worker["id"] != customer["id"]
    assert "email" not in worker and "user_id" not in worker
    assert request(client, viewer, "POST", "/support/threads", {"audience": "worker"})["id"] == worker["id"]
    first = send(client, viewer, worker["id"], "Private worker message", as_member=True, audience="worker")
    send(client, viewer, customer["id"], "Private client message", as_member=True, audience="client")
    reply = send(client, viewer, worker["id"], "Admin reply to worker only")
    assert first["from_support"] is False and reply["from_support"] is True
    mine = request(client, viewer, "GET", f"/support/threads/{worker['id']}?audience=worker", as_member=True)
    assert [m["body"] for m in mine["messages"]] == ["Private worker message", "Admin reply to worker only"]
    client_view = request(client, viewer, "GET", f"/support/threads/{customer['id']}?audience=client", as_member=True)
    assert [m["body"] for m in client_view["messages"]] == ["Private client message"]
    request(client, viewer, "GET", f"/support/threads/{worker['id']}?audience=client", status=404, as_member=True)
    send(client, viewer, worker["id"], as_member=True, audience="client", status=404)
    request(client, viewer, "POST", f"/support/threads/{worker['id']}/read?audience=client",
            {"message_id": reply["id"]}, status=404, as_member=True)
    assert mine["thread"]["unread"] == 1 and client_view["thread"]["unread"] == 0
    request(client, viewer, "POST", f"/support/threads/{worker['id']}/read?audience=worker",
            {"message_id": reply["id"]}, as_member=True)
    assert request(client, viewer, "GET", f"/support/threads/{worker['id']}?audience=worker", as_member=True)["thread"]["unread"] == 0
    outgoing = db.scalar(select(EmailOutbox))
    assert outgoing.payload["href"] == "/worker/support"


def test_legacy_preview_history_is_admin_only_and_cannot_receive_replies(client, db):
    viewer = make_worker(db, role=UserRole.SUPER_ADMIN)
    old = SupportThread(user_id=viewer.id, audience="legacy")
    db.add(old)
    db.flush()
    db.add(SupportMessage(thread_id=old.id, sender_id=viewer.id, from_support=False,
                          body="Previous mixed preview", request_id=str(uuid.uuid4())))
    db.commit()
    request(client, viewer, "GET", f"/support/threads/{old.id}?audience=client", status=404, as_member=True)
    request(client, viewer, "GET", f"/support/threads/{old.id}?audience=worker", status=404, as_member=True)
    assert request(client, viewer, "GET", f"/admin/support/{old.id}")["messages"][0]["body"] == "Previous mixed preview"
    assert str(old.id) not in [row["id"] for row in request(client, viewer, "GET", "/admin/support")["items"]]
    send(client, viewer, old.id, status=409)
    assert request(client, viewer, "POST", "/support/threads", {"audience": "worker"})["id"] != str(old.id)



def test_older_history_and_read_marker_never_hides_new_messages(client, db):
    member, admin = make_worker(db), make_worker(db, role=UserRole.ADMIN)
    thread = request(client, member, "POST", "/support/threads", {})["id"]
    messages = [send(client, member, thread, text=f"Message {i}") for i in range(4)]
    latest = request(client, admin, "GET", f"/support/threads/{thread}?limit=2")
    assert [item["body"] for item in latest["messages"]] == ["Message 2", "Message 3"]
    assert latest["has_more"]
    older = request(client, admin, "GET", f"/support/threads/{thread}?before={messages[2]['id']}")
    assert [item["body"] for item in older["messages"]] == ["Message 0", "Message 1"]
    request(client, admin, "POST", f"/support/threads/{thread}/read", {"message_id": messages[1]["id"]})
    assert request(client, admin, "GET", f"/support/threads/{thread}")["thread"]["unread"] == 2
    request(client, admin, "POST", f"/support/threads/{thread}/read", {"message_id": messages[0]["id"]})
    assert request(client, admin, "GET", f"/support/threads/{thread}")["thread"]["unread"] == 2


def test_notification_settings_and_general_admin_alert_forwarding(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    request(client, admin, "PUT", "/admin/notification-settings", {"emails": ["invalid"]}, status=422)
    request(client, admin, "PUT", "/admin/notification-settings", {"emails": ["a@business.org"] * 21}, status=422)
    request(client, admin, "PUT", "/admin/notification-settings", {"emails": ["team@business.org"]})
    notify.send(db, [admin], "claim_requested", reference="LS-1", href="/admin/tasks")
    db.commit()
    assert db.scalar(select(EmailOutbox)).payload["to"] == "team@business.org"
    notify.send(db, [admin], "claim_requested", reference="ROLLBACK", href="/admin/tasks")
    db.rollback()
    assert db.scalar(select(func.count()).select_from(EmailOutbox)) == 1
    request(client, worker, "GET", "/account/notifications?limit=0", status=422)
    for number in range(4):
        db.add(Notification(user_id=worker.id, kind="test", title=str(number), body=""))
    db.commit()
    page = request(client, worker, "GET", "/account/notifications?limit=2&offset=2")
    assert len(page["items"]) == 2 and not page["has_more"] and page["unread"] == 4


def test_outbox_keeps_mail_on_failure_and_retries(db, monkeypatch):
    email_outbox.enqueue(db, to="team@business.org", title="Support", body="<script>unsafe</script>",
                         href="/admin/support", kind="support_message")
    db.commit()
    monkeypatch.setattr(get_settings(), "resend_api_key", "test-only")
    calls = []
    def fail(**kwargs):
        calls.append(kwargs)
        return {"status": "failed"}
    monkeypatch.setattr(email_outbox, "send_email", fail)
    assert email_outbox.flush(db) == 0
    row = db.scalar(select(EmailOutbox))
    assert row.sent_at is None and row.attempts == 1
    assert "&lt;script&gt;" in calls[0]["html"] and "<script>unsafe" not in calls[0]["html"]
    row.next_attempt_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    monkeypatch.setattr(email_outbox, "send_email", lambda **kwargs: {"status": "sent"})
    assert email_outbox.flush(db) == 1 and row.sent_at is not None
    assert email_outbox.flush(db) == 0


def test_empty_chat_is_not_listed_until_someone_writes(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    thread = request(client, worker, "POST", "/support/threads", {})["id"]
    assert request(client, admin, "GET", "/admin/support")["items"] == []
    send(client, worker, thread)
    assert [t["id"] for t in request(client, admin, "GET", "/admin/support")["items"]] == [thread]
    request(client, admin, "POST", "/admin/support/clear", {"ids": [thread]})
    assert request(client, admin, "GET", "/admin/support")["items"] == []
    send(client, worker, thread, "One more thing")
    assert len(request(client, admin, "GET", "/admin/support")["items"]) == 1
