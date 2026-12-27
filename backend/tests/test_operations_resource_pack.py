"""Operations text stays private, and repeating an import preserves editorial decisions."""

import pytest
from sqlalchemy import func, select

from app.core.errors import Forbidden
from app.models import ResourceNote
from app.models.enums import UserRole
from app.security import signing
from app.services.resource_pack import entries, import_pack
from tests.conftest import make_worker, token_for


def test_preview_and_repeat_preserve_admin_edits_and_audiences(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db)
    customer = make_worker(db, role=UserRole.CLIENT)
    before = db.scalar(select(func.count()).select_from(ResourceNote))
    assert len(import_pack(db)["created"]) == 12
    assert db.scalar(select(func.count()).select_from(ResourceNote)) == before
    assert len(import_pack(db, admin, apply=True)["created"]) == 12
    db.commit()
    client_rows = client.get("/api/v1/client/resources", headers=token_for(customer)).json()
    worker_rows = client.get("/api/v1/worker/resources", headers=token_for(worker)).json()
    assert len(client_rows) == 5 and len(worker_rows) == 7
    assert not ({r["id"] for r in client_rows} & {r["id"] for r in worker_rows})
    assert client.get("/api/v1/client/resources").status_code == 401
    assert all(r["attachment_name"] is None for r in client_rows + worker_rows)
    note = db.get(ResourceNote, entries()[0][0])
    note.body, note.is_published = "Admin edited this guide", False
    db.commit()
    repeated = import_pack(db, admin, apply=True)
    db.commit()
    assert repeated["created"] == [] and len(repeated["existing"]) == 12
    db.refresh(note)
    assert note.body == "Admin edited this guide" and note.is_published is False
    assert len(client.get("/api/v1/client/resources", headers=token_for(customer)).json()) == 4


def test_only_admin_can_apply_and_text_does_not_depend_on_storage(db, monkeypatch):
    worker = make_worker(db)
    with pytest.raises(Forbidden):
        import_pack(db, worker, apply=True)
    with pytest.raises(Forbidden):
        import_pack(db, apply=True)
    monkeypatch.setattr(signing, "r2_configured", lambda: False)
    admin = make_worker(db, role=UserRole.ADMIN)
    assert len(import_pack(db, admin, apply=True)["created"]) == 12
    db.commit()
