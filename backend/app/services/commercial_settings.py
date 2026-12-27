"""Admin-owned commercial rates exposed to client-platform integrations."""

from decimal import Decimal

from sqlalchemy.orm import Session

from app import audit
from app.models import OperationalSetting, User

CLIENT_RATE_KEY = "client_rate_per_audio_minute"
QUOTE_RULES_KEY = "quote_rules"

QUOTE_RULES = {
    "tier_multipliers": {"standard": "1", "expedited": "1.5", "rush": "2", "same_day": "2.6666666667"},
    "surcharges": {"poor_audio": "0.50", "extra_speaker": "0.25", "heavy_accents": "0.50",
                   "true_verbatim": "0.25", "timestamps": "0.20"},
}


def quote_rules(db: Session) -> dict:
    """Tier multipliers and surcharges: the administrator's saved values, or the approved defaults."""
    setting = db.get(OperationalSetting, QUOTE_RULES_KEY)
    return setting.value if setting and setting.value else QUOTE_RULES


def set_quote_rules(db: Session, *, admin: User, rules: dict) -> dict:
    """Applies to new estimates and orders. Quotes already issued keep their saved price."""
    setting = db.get(OperationalSetting, QUOTE_RULES_KEY)
    previous = quote_rules(db)
    if setting is None:
        db.add(OperationalSetting(key=QUOTE_RULES_KEY, value=rules, updated_by=admin.id))
    else:
        setting.value, setting.updated_by = rules, admin.id
    audit.record(db, actor_id=admin.id, action="commercial.quote_rules_updated", entity_type="operational_setting",
                 entity_id=QUOTE_RULES_KEY, meta={"previous": previous, "new": rules})
    db.commit()
    return public_pricing(db)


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
        "quote_rules": quote_rules(db),
    }
