"""Single/bulk deletion permissions, atomic selections and private chat copies."""

import uuid

from app.models import AuditLog, ContactMessage, Notification, ResourceNote
from app.models.enums import UserRole
from tests.conftest import make_worker, token_for


def call(client, user, method, path, body=None, status=200):
    response = client.request(method, "/api/v1" + path, headers=token_for(user), json=body)
    assert response.status_code == status, response.text
    return response.json()


def send(client, user, path, text):
    return call(client, user, "POST", path + "/messages", {"body": text, "request_id": str(uuid.uuid4())})


def test_notification_deletion_is_owned_atomic_and_updates_unread(client, db):
    one, other = make_worker(db), make_worker(db)
    rows = [Notification(user_id=owner.id, kind="test", title="Notice", dedupe_key=str(i)) for i, owner in enumerate([one, one, other])]
    db.add_all(rows); db.commit()
    ids = [str(row.id) for row in rows]
    call(client, one, "POST", "/account/notifications/delete", {"ids": [ids[0], ids[2]]}, status=404)
    assert call(client, one, "GET", "/account/notifications")["unread"] == 2
    call(client, one, "DELETE", f"/account/notifications/{ids[0]}")
    feed = call(client, one, "GET", "/account/notifications")
    assert feed["unread"] == 1 and [row["id"] for row in feed["items"]] == [ids[1]]
    call(client, one, "POST", "/account/notifications/delete", {"ids": [ids[1]]})
    assert call(client, one, "GET", "/account/notifications")["items"] == []
    assert call(client, other, "GET", "/account/notifications")["unread"] == 1
    db.refresh(rows[0])
    assert rows[0].deleted_at and rows[0].dedupe_key == "0"  # reminders retain their deduplication tombstone
    call(client, one, "POST", "/account/notifications/delete", {"ids": []}, status=422)


def test_chat_message_deletion_and_clear_only_change_the_viewer_copy(client, db):
    admin, second_admin = make_worker(db, role=UserRole.ADMIN), make_worker(db, role=UserRole.ADMIN)
    worker, other = make_worker(db), make_worker(db)
    tid = call(client, worker, "POST", "/support/threads", {})["id"]
    member, staff = f"/support/threads/{tid}", f"/admin/support/{tid}"
    first = send(client, worker, member, "Question")
    reply = send(client, admin, staff, "Reply")
    call(client, other, "POST", member + "/messages/delete", {"ids": [first["id"]]}, status=404)
    call(client, worker, "POST", member + "/messages/delete", {"ids": [first["id"], str(uuid.uuid4())]}, status=404)
    assert len(call(client, worker, "GET", member)["messages"]) == 2
    call(client, worker, "POST", member + "/messages/delete", {"ids": [reply["id"]]})
    personal = call(client, worker, "GET", member)
    assert personal["thread"]["unread"] == 0 and personal["thread"]["last_message"] == "Question"
    assert len(personal["messages"]) == 1
    assert len(call(client, admin, "GET", staff)["messages"]) == 2
    call(client, worker, "POST", member + "/clear")
    assert call(client, worker, "GET", member)["messages"] == []
    call(client, admin, "POST", "/admin/support/clear", {"ids": [tid]})
    assert call(client, admin, "GET", "/admin/support")["items"] == []
    assert len(call(client, second_admin, "GET", staff)["messages"]) == 2
    send(client, worker, member, "New question")
    assert len(call(client, admin, "GET", staff)["messages"]) == 1
    assert len(call(client, admin, "GET", "/admin/support")["items"]) == 1


def test_superadmin_member_preview_does_not_delete_admin_copy(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    tid = call(client, admin, "POST", "/support/threads", {"audience": "worker"})["id"]
    send(client, admin, f"/admin/support/{tid}", "Support reply")
    call(client, admin, "POST", f"/support/threads/{tid}/clear?audience=client", status=404)
    call(client, admin, "POST", f"/support/threads/{tid}/clear?audience=worker")
    assert call(client, admin, "GET", f"/support/threads/{tid}?audience=worker")["messages"] == []
    assert len(call(client, admin, "GET", f"/admin/support/{tid}")["messages"]) == 1


def test_contact_and_resource_bulk_deletion_is_admin_only_and_atomic(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    contacts = [ContactMessage(name="Test", email="test@example.com", topic="Other", message="Question") for _ in range(2)]
    notes = [ResourceNote(title=f"Guide {i}", body="Guide", audience="worker") for i in range(2)]
    db.add_all(contacts + notes); db.commit()
    for path, rows in [("/admin/contact-messages", contacts), ("/admin/resources", notes)]:
        ids = [str(row.id) for row in rows]
        call(client, worker, "POST", path + "/delete", {"ids": ids}, status=403)
        call(client, admin, "POST", path + "/delete", {"ids": [ids[0], str(uuid.uuid4())]}, status=404)
        assert db.get(type(rows[0]), rows[0].id) is not None
        assert call(client, admin, "POST", path + "/delete", {"ids": ids})["deleted"] == 2
    from sqlalchemy import select
    assert db.scalars(select(AuditLog).where(AuditLog.action == "contact.deleted")).all()
