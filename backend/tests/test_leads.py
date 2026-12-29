"""Commercial ownership, opt-out and captured-payment attribution."""
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.api.v1.leads import FollowupIn, LeadIn, LeadPatch
from app.core.errors import Conflict, NotFound
from app.models import AccessRole, AccessRolePermission, LeadEvent, UserAccessRole
from app.models.enums import UserRole
from app.services import leads, roles
from tests.conftest import make_order, make_worker, token_for


def test_owned_pipeline_optout_and_payment_dedup(db):
    roles.sync(db)
    operator=make_worker(db,role=UserRole.ADMIN);other=make_worker(db)
    role=AccessRole(name="Only own leads");db.add(role);db.flush()
    db.add_all([AccessRolePermission(role_id=role.id,permission_id=p) for p in ("leads.view","leads.edit")]);db.add(UserAccessRole(user_id=operator.id,role_id=role.id));db.commit()
    row=leads.create(db,operator,LeadIn(name="Prospect",email="Example@firm.test"));identity=uuid.UUID(row["id"])
    with pytest.raises(NotFound):leads.owned(db,other,identity)
    leads.update(db,operator,identity,LeadPatch(opted_out=True))
    with pytest.raises(Conflict):leads.followup(db,operator,identity,FollowupIn(due_at=datetime.now(UTC),note="Call"))
    leads.update(db,operator,identity,LeadPatch(opted_out=False))
    link=leads.token(db,operator,identity)["url"].split("intake=")[1]
    client=make_worker(db,role=UserRole.CLIENT);order=make_order(db);order.client_id=client.id
    leads.attach(db,client,link,order)
    leads.sync_order(db,order,"quotation","quote:one");assert leads.owned(db,operator,identity).stage=="quoted"
    leads.sync_order(db,order,"deposit_paid","payment:one");leads.sync_order(db,order,"deposit_paid","payment:one");db.commit()
    assert leads.owned(db,operator,identity).stage=="won"
    assert db.scalar(select(func.count()).select_from(LeadEvent).where(LeadEvent.event_key=="payment:one"))==1
    assert "intake" not in leads.out(db,leads.owned(db,operator,identity),True)


def test_followup_queue_and_duplicate_matching(client, db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    head = token_for(boss)
    add = lambda **body: client.post("/api/v1/admin/leads", json=body, headers=head).json()
    first = add(name="Ann Lee", phone="+1 (512) 555-0199", company="Lee Law")
    phone, firm, other = add(name="A. Lee", phone="1 512 555 0199"), add(name="ann lee", company="lee law"), add(name="Someone")
    found = client.get(f"/api/v1/admin/leads/{first['id']}/duplicates", headers=head).json()
    assert {row["id"] for row in found} == {phone["id"], firm["id"]}

    for lead, days in ((first, 2), (phone, -1), (other, -3)):
        due = (datetime.now(UTC) + timedelta(days=days)).isoformat()
        client.post(f"/api/v1/admin/leads/{lead['id']}/followups", json={"note": "Call", "due_at": due}, headers=head)
    client.patch(f"/api/v1/admin/leads/{other['id']}", json={"opted_out": True}, headers=head)
    queue = client.get("/api/v1/admin/leads/followups", headers=head).json()
    assert [row["lead_id"] for row in queue] == [phone["id"], first["id"]]  # Opted-out leads are never chased.
    changed = client.patch(f"/api/v1/admin/leads/{first['id']}", json={"channel": "linkedin", "campaign": "Spring"}, headers=head).json()
    assert (changed["channel"], changed["campaign"]) == ("linkedin", "Spring")


def test_intake_link_opens_the_sign_in_page(db):
    boss = make_worker(db, role=UserRole.SUPER_ADMIN)
    row = leads.create(db, boss, LeadIn(name="Prospect"))
    assert "/login?intake=" in leads.token(db, boss, uuid.UUID(row["id"]))["url"]
