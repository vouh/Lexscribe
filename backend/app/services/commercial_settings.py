"""Admin-owned commercial rates exposed to client-platform integrations."""

from decimal import Decimal

from sqlalchemy.orm import Session

from app import audit
from app.models import OperationalSetting, User

CLIENT_RATE_KEY = "client_rate_per_audio_minute"

QUOTE_RULES = {
    "tier_multipliers": {"standard": "1", "expedited": "1.5", "rush": "2", "same_day": "2.6666666667"},
    "surcharges": {"poor_audio": "0.50", "extra_speaker": "0.25", "heavy_accents": "0.50",
                   "true_verbatim": "0.25", "timestamps": "0.20"},
}


def client_audio_minute_rate(db: Session) -> Decimal | None:
    setting = db.get(OperationalSetting, CLIENT_RATE_KEY)
    if setting is None or setting.value is None:
        return None
    return Decimal(str(setting.value))


def set_client_audio_minute_rate(db: Session, *, admin: User, rate: Decimal) -> dict:
    setting = db.get(OperationalSetting, CLIENT_RATE_KEY)
    if setting is None:
        setting = OperationalSetting(key=CLIENT_RATE_KEY, value=str(rate), updated_by=admin.id)
        db.add(setting)
    else:
        setting.value = str(rate)
        setting.updated_by = admin.id
    audit.record(db, actor_id=admin.id, action="commercial.client_audio_minute_rate_updated",
                 entity_type="operational_setting", entity_id=CLIENT_RATE_KEY,
                 meta={"rate_per_audio_minute": str(rate), "currency": "USD"})
    db.commit()
    return public_pricing(db)


def public_pricing(db: Session) -> dict:
    rate = client_audio_minute_rate(db)
    return {
        "basis": "per_audio_minute",
        "rate_per_audio_minute": str(rate) if rate is not None else None,
        "currency": "USD",
        "configured": rate is not None and rate > 0,
        "quote_rules": QUOTE_RULES,
    }
