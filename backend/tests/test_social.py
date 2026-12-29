"""Approval is version-bound; shifts use aware timestamps."""
import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.api.v1.social import ContentIn, ShiftIn, TransitionIn, create, edit, transition
from app.core.errors import Conflict
from app.models.enums import UserRole
from tests.conftest import make_worker, token_for


def test_content_edit_revokes_approval(db):
    admin=make_worker(db,role=UserRole.SUPER_ADMIN)
    body=ContentIn(title="Original",body="Approved text",channel="LinkedIn")
    row=create(body,admin,db);identity=row['id']
    for action in ('submit','review','approve'):
        transition(identity,action,TransitionIn(evidence='Checked the source'),admin,db)
    result=transition(identity,'schedule',TransitionIn(scheduled_at=datetime.now(UTC)+timedelta(days=1)),admin,db)
    assert result['approved_hash'] and len(result['approvals'])==2
    edit(identity,body.model_copy(update={'body':'Changed text'}),admin,db)
    with pytest.raises(Conflict):transition(identity,'publish',TransitionIn(published_url='https://example.com/post'),admin,db)
    from app.models import ContentItem
    item=db.get(ContentItem,identity)
    assert item.approved_hash is None and item.status=='draft' and item.approvals[1]['body']=='Approved text'

def test_shift_rejects_naive_times():
    with pytest.raises(ValueError):ShiftIn(person_id=uuid.uuid4(),starts_at=datetime(2027,1,1),ends_at=datetime(2027,1,2),pod='A',channel='Support')


def test_shifts_can_be_changed_and_removed_without_double_booking(client, db):
    boss, expert = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    head = token_for(boss)
    start = datetime.now(UTC) + timedelta(days=1)
    body = {"person_id": str(expert.id), "starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=8)).isoformat(), "pod": "A", "channel": "Support"}
    shift = client.post("/api/v1/admin/rota", json=body, headers=head).json()
    assert client.post("/api/v1/admin/rota", json=body, headers=head).status_code == 409
    changed = client.put(f"/api/v1/admin/rota/{shift['id']}", json={**body, "pod": "B"}, headers=head)
    assert changed.status_code == 200, changed.text
    mine = client.get("/api/v1/worker/rota", headers=token_for(expert)).json()
    assert [(row["pod"], row["backup"]) for row in mine] == [("B", False)]
    assert client.delete(f"/api/v1/admin/rota/{shift['id']}", headers=token_for(expert)).status_code == 403
    assert client.delete(f"/api/v1/admin/rota/{shift['id']}", headers=head).status_code == 204
    assert client.get("/api/v1/worker/rota", headers=token_for(expert)).json() == []
