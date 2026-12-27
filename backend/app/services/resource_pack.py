"""Import the reviewed operations text pack without overwriting admin-edited notes."""

import json
import uuid
from pathlib import Path

from app import audit
from app.core.errors import Forbidden
from app.models import ResourceNote, User
from app.models.enums import ADMIN_ROLES, UserStatus
from app.schemas.resources import ResourceNoteIn

NAMESPACE = uuid.UUID("61c1b41b-5cf8-49ee-836a-c2bbd8364f59")
PACK = Path(__file__).resolve().parents[1] / "data" / "operations_resources.json"


def entries():
    rows = json.loads(PACK.read_text(encoding="utf-8"))
    seen = set()
    result = []
    for row in rows:
        key = row["key"]
        if key in seen:
            raise ValueError("Duplicate resource pack key")
        seen.add(key)
        body = ResourceNoteIn.model_validate({k: v for k, v in row.items() if k != "key"})
        result.append((uuid.uuid5(NAMESPACE, key), body))
    return result


def import_pack(db, actor: User | None = None, *, apply=False):
    """Caller commits the entire import. Existing notes are always preserved."""
    if apply and (actor is None or actor.role not in ADMIN_ROLES or actor.status != UserStatus.ACTIVE):
        raise Forbidden("An active administrator must publish the resource pack")
    report = {"created": [], "existing": []}
    for note_id, body in entries():
        if db.get(ResourceNote, note_id) is not None:
            report["existing"].append({"id": str(note_id), "audience": body.audience, "title": body.title})
            continue
        if apply:
            db.add(ResourceNote(id=note_id, created_by=actor.id, **body.model_dump()))
            audit.record(db, actor_id=actor.id, action="resource.created", entity_type="resource_note",
                         entity_id=note_id, meta={"title": body.title, "audience": body.audience,
                                                 "source": "operations-text-pack-v1"})
        report["created"].append({"id": str(note_id), "audience": body.audience, "title": body.title})
    return report
