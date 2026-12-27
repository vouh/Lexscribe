"""Central audit-trail writer (who did what, when, to which entity)."""

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog


def record(
    db: Session,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | str,
    meta: dict[str, Any] | None = None,
    ip: str | None = None,
) -> None:
    """Add an audit row to the caller's transaction so it commits or rolls back with the change."""
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            meta=meta or {},
            ip=ip,
        )
    )
    # Same transaction: notifications commit or roll back with the change they describe.
    from app.services import notify

    notify.on_audit(db, action=action, entity_id=str(entity_id), actor_id=actor_id, meta=meta or {})
