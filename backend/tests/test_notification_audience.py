"""One account can be admin, worker and client. Each dashboard lists only its own notifications."""

from app.models import Notification
from app.models.enums import UserRole
from tests.conftest import make_worker, token_for

URL = "/api/v1/account/notifications"


def test_each_dashboard_has_its_own_inbox(client, db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    rows = [
        ("payment_received_admin", "/admin/orders/1"),
        ("support_message", None),
        ("task_offered", "/worker/tasks/1"),
        ("support_reply", "/worker/support"),
        ("support_reply", "/client/support"),
        ("payment_received", "/client/orders/1"),
        ("account_approved", "/login"),
    ]
    db.add_all([Notification(user_id=boss.id, kind=kind, title=kind, href=href) for kind, href in rows])
    db.commit()

    def inbox(audience=None):
        answer = client.get(URL, params={"audience": audience} if audience else {}, headers=token_for(boss))
        assert answer.status_code == 200, answer.text
        return answer.json()

    def hrefs(audience):
        return {item["href"] for item in inbox(audience)["items"]}

    assert hrefs("admin") == {"/admin/orders/1", None}
    assert hrefs("worker") == {"/worker/tasks/1", "/worker/support", "/login"}
    assert hrefs("client") == {"/client/support", "/client/orders/1", "/login"}
    assert inbox()["unread"] == 7
    assert client.get(URL, params={"audience": "other"}, headers=token_for(boss)).status_code == 422

    assert client.post(f"{URL}/read-all", params={"audience": "worker"}, headers=token_for(boss)).status_code == 200
    db.expire_all()
    assert [inbox(name)["unread"] for name in ("worker", "admin", "client")] == [0, 2, 2]
