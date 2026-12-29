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


SUPPLEMENT_RATES = "optional_document_rates"

def supplement_rates(db):
    row = db.get(OperationalSetting, SUPPLEMENT_RATES)
    return row.value if row else {"proofreading_per_page": None, "redaction_per_page": None}

def set_supplement_rates(db, admin, values):
    row = db.get(OperationalSetting, SUPPLEMENT_RATES)
    if row is None:
        row = OperationalSetting(key=SUPPLEMENT_RATES, value=values, updated_by=admin.id)
        db.add(row)
    else:
        row.value, row.updated_by = values, admin.id
    audit.record(db, actor_id=admin.id, action="commercial.document_rates_updated", entity_type="operational_setting", entity_id=SUPPLEMENT_RATES)
    db.commit()
    return values

def suggestion(db, order):
    """Staff-only guidance from measured media and confirmed details; never issues a quote."""
    from types import SimpleNamespace

    from sqlalchemy import func, select

    from app.models import MediaFile, OrderControl, OrderIntake
    from app.models.enums import MediaKind
    from app.services.intake import estimate
    control = db.get(OrderControl, order.id)
    intake = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    if control is None or control.confirmed_at is None or intake is None:
        return None
    details = intake.details or {}
    seconds = db.scalar(select(func.sum(MediaFile.duration_seconds)).where(MediaFile.order_id == order.id, MediaFile.kind == MediaKind.ORIGINAL)) or 0
    source = SimpleNamespace(service=details.get("service", "transcription"), delivery_tier=order.delivery_tier,
        audio_quality=details.get("audio_quality", "good"), speakers=int(details.get("speakers", 2)),
        heavy_accents=bool(details.get("heavy_accents")), verbatim_mode=order.verbatim_mode,
        timestamp_mode=order.timestamp_mode or "off", audio_seconds=seconds, language=details.get("language", "English"),
        hard_deadline=details.get("hard_deadline"), multi_volume=details.get("multi_volume") or "")
    estimate_result = estimate(db, source)
    rates, pages = supplement_rates(db), details.get("estimated_pages")
    items = []
    if source.service == "proofreading":
        if not pages or not rates.get("proofreading_per_page"):
            return None
        items.append({"label": "Proofreading", "amount": str(Decimal(str(pages)) * Decimal(rates["proofreading_per_page"]))})
    elif "amount" in estimate_result:
        items.append({"label": "Transcription", "amount": estimate_result["amount"]})
    else:
        return None
    if order.redacted_copy_required and pages and rates.get("redaction_per_page"):
        items.append({"label": "Redacted copy", "amount": str(Decimal(str(pages)) * Decimal(rates["redaction_per_page"]))})
    return {"amount": str(sum(Decimal(i["amount"]) for i in items).quantize(Decimal(".01"))), "currency": "USD", "items": items, "audio_seconds": seconds, "estimated_pages": pages}
