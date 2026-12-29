"""Staff roles are stored in the database and decide what each admin can open and change."""

import importlib
import pkgutil
import uuid

import pytest
from sqlalchemy import select

import app.api.v1 as api
from app.models import AccessRole, AuditLog, Notification, User
from app.models.enums import AssignmentStatus, UserRole, UserStatus
from app.models.production import Quote
from app.security import rbac
from app.services import access, notify, roles
from tests.conftest import make_assignment, make_order, make_worker, token_for

ROLES, STAFF = "/api/v1/admin/access/roles", "/api/v1/admin/access/staff"


@pytest.fixture
def boss(db):
    roles.sync(db)
    return make_worker(db, role=UserRole.SUPER_ADMIN)


def staff_with(client, db, boss, *permissions) -> User:
    """A new admin whose role grants exactly these."""
    user = make_worker(db, role=UserRole.ADMIN)
    made = client.post(ROLES, json={"name": f"Role {uuid.uuid4().hex[:8]}", "permission_ids": permissions}, headers=token_for(boss))
    assert made.status_code == 201, made.text
    put = client.put(f"{STAFF}/{user.id}", json={"role_id": made.json()["id"]}, headers=token_for(boss))
    assert put.status_code == 200, put.text
    return user


def test_role_change_audit_names_the_account_and_role(client, db, boss):
    person = make_worker(db)
    original_name = person.full_name
    made = client.post(ROLES, json={"name": "QA Lead", "permission_ids": ["qa.view"]}, headers=token_for(boss))
    assert made.status_code == 201, made.text
    changed = client.put(f"{STAFF}/{person.id}", json={"role_id": made.json()["id"]}, headers=token_for(boss))
    assert changed.status_code == 200, changed.text
    row = db.scalar(select(AuditLog).where(AuditLog.action == "user.access_changed", AuditLog.entity_id == str(person.id)))
    assert row.meta["account_name"] == original_name
    person.full_name = "Renamed member"
    db.commit()
    logs = client.get("/api/v1/admin/audit", headers=token_for(boss)).json()["items"]
    entry = next(item for item in logs if item["id"] == str(row.id))
    assert entry["label"] == f"Changed {original_name}'s role to QA Lead"
    assert entry["actor"] == boss.full_name


def test_legacy_access_audit_resolves_the_affected_member(db):
    from app.services import audit_text

    person = make_worker(db)
    row = AuditLog(action="user.access_changed", entity_type="user", entity_id=str(person.id), meta={"role": "Finance"})
    assert audit_text.explain(db, [row])[0]["label"] == f"Changed {person.full_name}'s role to Finance"
    row.meta = {"added": "QA Lead"}
    assert audit_text.explain(db, [row])[0]["label"] == f"Assigned QA Lead to {person.full_name}"
    row.meta = {"removed": "QA Lead"}
    assert audit_text.explain(db, [row])[0]["label"] == f"Removed QA Lead from {person.full_name}"


def test_every_admin_endpoint_names_its_permission():
    """A new /admin route without a permission would be open to every admin, so it fails here."""
    allowed = {rbac.current_super_admin, rbac._super_admin_or_read_only}
    missing, unknown, seen = [], set(), 0
    for module in pkgutil.iter_modules(api.__path__):
        router = getattr(importlib.import_module(f"app.api.v1.{module.name}"), "router", None)
        for route in router.routes if router else []:
            if "/admin/" not in route.path:
                continue
            seen += 1
            calls = [d.call for d in route.dependant.dependencies]
            named = [p for call in calls for p in getattr(call, "permissions", ())]
            unknown |= set(named) - access.KNOWN
            if not named and not allowed & set(calls):
                missing.append(f"{route.methods} {route.path}")
    assert seen > 100 and missing == [] and unknown == set()


def test_create_edit_and_delete_a_role(client, db, boss):
    head = token_for(boss)
    listed = client.get("/api/v1/admin/access/permissions", headers=head).json()
    assert [p["id"] for p in listed] == [item[0] for item in access.CATALOG]
    role = client.post(ROLES, json={"name": "QA", "permission_ids": ["qa.approve"]}, headers=head).json()
    assert role["permission_ids"] == ["qa.approve", "qa.view"]  # Changing a section includes seeing it.
    assert client.post(ROLES, json={"name": "qa", "permission_ids": ["qa.view"]}, headers=head).status_code == 409
    assert client.post(ROLES, json={"name": "Super Admin", "permission_ids": ["qa.view"]}, headers=head).status_code == 409
    assert client.post(ROLES, json={"name": "Odd", "permission_ids": ["qa.everything"]}, headers=head).status_code == 400
    edited = client.patch(f"{ROLES}/{role['id']}", json={"name": "QA team", "permission_ids": ["tasks.view"]}, headers=head)
    assert edited.json()["name"] == "QA team" and edited.json()["permission_ids"] == ["tasks.view"]

    user = make_worker(db, role=UserRole.ADMIN)
    client.put(f"{STAFF}/{user.id}", json={"role_id": role["id"]}, headers=head)
    assert client.get("/api/v1/admin/tasks", headers=token_for(user)).status_code == 200
    assert client.delete(f"{ROLES}/{role['id']}", headers=head).status_code == 204
    assert client.get("/api/v1/admin/tasks", headers=token_for(user)).status_code == 403  # Whoever had it loses it.
    actions = set(db.scalars(select(AuditLog.action)))
    assert {"role.created", "role.updated", "role.deleted", "user.access_changed"} <= actions


def test_the_role_decides_what_opens_and_changes_apply_at_once(client, db, boss):
    user = staff_with(client, db, boss, "finance.view")
    head = token_for(user)
    assert client.get("/api/v1/admin/finance", headers=head).status_code == 200
    assert client.get("/api/v1/admin/tasks", headers=head).status_code == 403
    assert client.post("/api/v1/admin/wallets/push-payable", headers=head).status_code == 403
    session = client.get("/api/v1/public/session", headers=head).json()
    assert session["permissions"] == ["finance.view", "worker:self"] and not session["super_admin"]
    client.patch(f"{ROLES}/{user.access_roles[0].id}", json={"permission_ids": ["tasks.view"]}, headers=token_for(boss))
    assert client.get("/api/v1/admin/finance", headers=head).status_code == 403
    assert client.get("/api/v1/admin/tasks", headers=head).status_code == 200


def test_an_admin_without_a_role_opens_nothing(client, db, boss):
    user = make_worker(db, role=UserRole.ADMIN)
    client.put(f"{STAFF}/{user.id}", json={}, headers=token_for(boss))
    assert client.get("/api/v1/admin/overview", headers=token_for(user)).status_code == 403
    assert client.get("/api/v1/admin/orders", headers=token_for(user)).status_code == 403


def test_read_only_sees_every_page_and_changes_nothing(client, db, boss):
    read_only = db.scalar(select(AccessRole).where(AccessRole.is_read_only))
    user = make_worker(db, role=UserRole.ADMIN)
    client.put(f"{STAFF}/{user.id}", json={"role_id": str(read_only.id)}, headers=token_for(boss))
    head = token_for(user)
    for page in ("overview", "tasks", "orders", "finance", "users", "audit", "contact-messages", "access/roles", "access/staff"):
        assert client.get(f"/api/v1/admin/{page}", headers=head).status_code == 200, page
    assert client.post(ROLES, json={"name": "Mine", "permission_ids": ["qa.view"]}, headers=head).status_code == 403
    assert client.put("/api/v1/admin/ai-access", json={"enabled": False}, headers=head).status_code == 403
    assert client.get("/api/v1/public/session", headers=head).json()["read_only"] is True
    assert client.patch(f"{ROLES}/{read_only.id}", json={"name": "X"}, headers=token_for(boss)).status_code == 409


def test_only_super_admins_manage_roles(client, db, boss):
    admin = make_worker(db, role=UserRole.ADMIN)  # Every permission, but not a super admin.
    head = token_for(admin)
    assert client.get(ROLES, headers=head).status_code == 403
    assert client.put(f"{STAFF}/{admin.id}", json={"super_admin": True}, headers=head).status_code == 403
    assert client.put(f"{STAFF}/{boss.id}", json={}, headers=token_for(boss)).status_code == 403


def test_staff_cannot_take_over_or_create_powerful_accounts(client, db, boss):
    manager, colleague = staff_with(client, db, boss, "users.edit"), make_worker(db, role=UserRole.ADMIN)
    head, path = token_for(manager), f"/api/v1/admin/users/{colleague.id}"
    assert client.post(f"{path}/resend-invite", headers=head).status_code == 403
    assert client.patch(path, json={"status": "suspended"}, headers=head).status_code == 403
    worker = make_worker(db)
    promoted = client.patch(f"/api/v1/admin/users/{worker.id}", json={"role": "admin"}, headers=head)
    assert promoted.status_code == 200 and promoted.json()["has_access"] is False
    assert client.get("/api/v1/admin/tasks", headers=token_for(worker)).status_code == 403


def test_someone_can_have_several_roles_and_the_role_editor_picks_its_people(client, db, boss):
    head, user = token_for(boss), make_worker(db, role=UserRole.ADMIN)
    made = [client.post(ROLES, json={"name": n, "permission_ids": [p]}, headers=head).json()
            for n, p in (("Money", "finance.view"), ("Work", "tasks.view"))]  # fmt: skip
    client.put(f"{STAFF}/{user.id}", json={"role_id": made[0]["id"]}, headers=head)
    people = f"{ROLES}/{made[1]['id']}"
    assert [m["id"] for m in client.patch(people, json={"member_ids": [str(user.id)]}, headers=head).json()["members"]] == [str(user.id)]
    for page in ("finance", "tasks"):
        assert client.get(f"/api/v1/admin/{page}", headers=token_for(user)).status_code == 200, page
    row = next(r for r in client.get("/api/v1/admin/users", headers=head).json() if r["id"] == str(user.id))
    assert row["access_roles"] == ["Money", "Work"] and row["permissions"] == ["finance.view", "tasks.view"]
    # Read Only next to other roles still changes nothing. Only its people can be edited.
    read_only = next(r for r in client.get(ROLES, headers=head).json() if r["is_read_only"])
    assert client.patch(f"{ROLES}/{read_only['id']}", json={"member_ids": [str(user.id)]}, headers=head).status_code == 200
    client.patch(people, json={"permission_ids": ["tasks.delete"]}, headers=head)
    session = client.get("/api/v1/public/session", headers=token_for(user)).json()
    assert session["read_only"] and "tasks.delete" not in session["permissions"]
    client.patch(f"{ROLES}/{read_only['id']}", json={"member_ids": []}, headers=head)
    client.patch(people, json={"member_ids": []}, headers=head)
    assert client.get("/api/v1/admin/tasks", headers=token_for(user)).status_code == 403
    assert client.get("/api/v1/admin/finance", headers=token_for(user)).status_code == 200
    assert client.patch(people, json={"member_ids": [str(make_worker(db).id)]}, headers=head).status_code == 409


def test_deleting_a_role_keeps_personal_versions_of_it(client, db, boss):
    head, user = token_for(boss), make_worker(db, role=UserRole.ADMIN)
    role = client.post(ROLES, json={"name": "Desk", "permission_ids": ["finance.view"]}, headers=head).json()
    client.put(f"{STAFF}/{user.id}", json={"role_id": role["id"], "permission_ids": ["finance.view", "tasks.view"]}, headers=head)
    assert client.delete(f"{ROLES}/{role['id']}", headers=head).status_code == 204
    assert client.get("/api/v1/admin/tasks", headers=token_for(user)).status_code == 200


def test_ticks_that_differ_become_that_persons_own_role(client, db, boss):
    head = token_for(boss)
    role = client.post(ROLES, json={"name": "Finance", "permission_ids": ["finance.view"]}, headers=head).json()
    user = make_worker(db, role=UserRole.ADMIN)
    body = {"role_id": role["id"], "permission_ids": ["finance.view", "orders.view"]}
    own = client.put(f"{STAFF}/{user.id}", json=body, headers=head).json()
    assert own["customised"] and own["role_id"] == role["id"] and own["permission_ids"] == ["finance.view", "orders.view"]
    assert client.get("/api/v1/admin/orders", headers=token_for(user)).status_code == 200
    shared = next(r for r in client.get(ROLES, headers=head).json() if r["id"] == role["id"])
    assert shared["permission_ids"] == ["finance.view"]
    # Back to the plain role: the personal copy goes away.
    plain = client.put(f"{STAFF}/{user.id}", json={"role_id": role["id"], "permission_ids": ["finance.view"]}, headers=head).json()
    assert not plain["customised"]
    assert db.scalar(select(AccessRole).where(AccessRole.base_role_id.is_not(None))) is None


def test_a_worker_can_be_given_staff_access_and_lose_it_again(client, db, boss):
    head, worker = token_for(boss), make_worker(db, role=UserRole.PROOFREADER)
    role = client.post(ROLES, json={"name": "QA", "permission_ids": ["qa.view"]}, headers=head).json()
    assert client.put(f"{STAFF}/{worker.id}", json={"role_id": role["id"]}, headers=head).json()["account"] == "admin"
    assert client.get("/api/v1/admin/qa-tasks", headers=token_for(worker)).status_code == 200
    assert client.get("/api/v1/worker/overview", headers=token_for(worker)).status_code == 200
    client.patch(f"/api/v1/admin/users/{worker.id}", json={"role": "proofreader"}, headers=head)
    db.refresh(worker)
    assert worker.access_roles == []
    client_user = make_worker(db, role=UserRole.CLIENT)
    assert client.put(f"{STAFF}/{client_user.id}", json={"role_id": role["id"]}, headers=head).status_code == 409


def test_transcripts_stay_closed_to_staff_without_tasks_or_qa(client, db, boss):
    task = make_assignment(db, make_worker(db), make_order(db), status=AssignmentStatus.IN_PROGRESS)
    finance, qa = staff_with(client, db, boss, "finance.view"), staff_with(client, db, boss, "qa.view", "orders.files")
    for path in (f"/api/v1/work/{task.id}", f"/api/v1/worker/assignments/{task.id}/workspace", f"/api/v1/client/orders/{task.order_id}"):
        assert client.get(path, headers=token_for(finance)).status_code in (403, 404), path
        assert client.get(path, headers=token_for(qa)).status_code == 200, path
    speaker = client.post(f"/api/v1/worker/assignments/{task.id}/speakers", json={"label": "Z"}, headers=token_for(qa))
    assert speaker.status_code == 404  # Seeing someone's work is not enough to change it.


def test_client_prices_are_left_out_without_a_price_permission(client, db, boss):
    from datetime import UTC, datetime, timedelta

    order = make_order(db)
    task = make_assignment(db, make_worker(db), order)
    db.add(Quote(order_id=order.id, amount=75, currency="USD", payment_status="paid", breakdown={"reviewed": True},
                 expires_at=datetime.now(UTC) + timedelta(days=1)))  # fmt: skip
    db.commit()
    plain = staff_with(client, db, boss, "orders.view", "orders.files", "tasks.view", "dashboard.view")
    priced = staff_with(client, db, boss, "orders.view", "orders.files", "tasks.view", "finance.view", "dashboard.view")

    def seen(user):
        def get(path):
            answer = client.get(f"/api/v1/admin/{path}", headers=token_for(user))
            assert answer.status_code == 200, answer.text
            return answer.json()

        return (get("orders")[0]["quote"]["amount"], get(f"orders/{order.id}")["quotes"][0]["amount"],
                get(f"tasks/{task.id}/details")["task"]["client_price"], get("overview")["kpis"]["received"])  # fmt: skip

    assert seen(plain) == (None, None, None, None)
    assert None not in seen(priced)


def test_approving_and_sending_are_separate_permissions(client, db, boss):
    task = make_assignment(db, make_worker(db), make_order(db), status=AssignmentStatus.IN_PROGRESS)
    qa, editor = staff_with(client, db, boss, "qa.approve", "orders.files"), staff_with(client, db, boss, "tasks.edit", "orders.files")
    path = f"/api/v1/admin/tasks/{task.id}"
    sent = client.post(f"{path}/finalize", json={"approve": True, "push": True}, headers=token_for(qa))
    assert sent.status_code == 403 and "sending" in sent.json()["detail"]
    done = client.put(f"{path}/status", json={"status": "completed"}, headers=token_for(editor))
    assert done.status_code == 403 and "approving" in done.json()["detail"]


def test_staff_are_told_only_about_what_they_can_open(client, db, boss):
    finance, support = staff_with(client, db, boss, "finance.view"), staff_with(client, db, boss, "support.view")
    assert set(notify._ADMIN_NEEDS) == {kind for kind, (who, *_) in notify.DEFAULTS.items() if who == "Admin"}
    notify.send(db, notify.admins(db, "payment_failed"), "payment_failed", reference="LS-1")
    db.commit()
    told = set(db.scalars(select(Notification.user_id).where(Notification.kind == "payment_failed")))
    assert told == {boss.id, finance.id} and support.id not in told


def test_full_admins_also_get_permissions_added_later(db):
    roles.sync(db)
    from app.models import AccessRolePermission, Permission

    full, part = AccessRole(name="Full"), AccessRole(name="Part")
    db.add_all([full, part])
    db.flush()
    before = [p for p in access.KNOWN if p != "audit.view"]
    db.add_all([AccessRolePermission(role_id=full.id, permission_id=p) for p in before])
    db.add(AccessRolePermission(role_id=part.id, permission_id="qa.view"))
    db.delete(db.get(Permission, "audit.view"))
    db.commit()
    roles.sync(db)
    held = lambda role: set(db.scalars(select(AccessRolePermission.permission_id).where(AccessRolePermission.role_id == role.id)))
    assert held(full) == access.KNOWN and held(part) == {"qa.view"}


def test_suspended_accounts_cannot_be_given_access(client, db, boss):
    user = make_worker(db)
    user.status = UserStatus.SUSPENDED
    db.commit()
    assert client.put(f"{STAFF}/{user.id}", json={"super_admin": True}, headers=token_for(boss)).status_code == 409
