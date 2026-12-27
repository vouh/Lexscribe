"""Admin-controlled AI availability gates."""

from sqlalchemy.orm import Session

from app import audit
from app.models import OperationalSetting, User

GLOBAL_KEY = "ai_globally_enabled"


def global_enabled(db: Session) -> bool:
    setting = db.get(OperationalSetting, GLOBAL_KEY)
    return bool(setting.value) if setting else True


def set_global(db: Session, *, admin: User, enabled: bool) -> dict[str, bool]:
    setting = db.get(OperationalSetting, GLOBAL_KEY)
    if setting is None:
        setting = OperationalSetting(key=GLOBAL_KEY, value=enabled, updated_by=admin.id)
        db.add(setting)
    else:
        setting.value = enabled
        setting.updated_by = admin.id
    audit.record(db, actor_id=admin.id, action="ai.global_access_updated", entity_type="operational_setting",
                 entity_id=GLOBAL_KEY, meta={"enabled": enabled})
    db.commit()
    return {"enabled": enabled}


def worker_can_use_ai(db: Session, worker: User) -> bool:
    return global_enabled(db) and bool(worker.worker_profile and worker.worker_profile.ai_enabled)
