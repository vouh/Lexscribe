"""Resolve the unsigned launch template from structured order fields."""

from app.core.errors import DomainError

PROCEEDINGS = ("hearing", "trial", "motion", "deposition", "euo", "sworn_statement", "non_court")
TIMESTAMP_MODES = ("off", "periodic", "speaker_change")


def validate_options(options):
    allowed = {"include_index", "include_appearances", "b3_ruled", "caption", "font", "margin_inches",
               "stipulations", "recording_date", "parties", "volume_pages"}
    if set(options) - allowed:
        raise DomainError("Unknown template option", code="INVALID_TEMPLATE")
    for key in ("include_index", "include_appearances", "b3_ruled"):
        if key in options and not isinstance(options[key], bool):
            raise DomainError("Invalid template option", code="INVALID_TEMPLATE")
    if options.get("font", "courier_new") not in {"courier_new", "times_new_roman", "arial"}:
        raise DomainError("Unsupported house font", code="INVALID_TEMPLATE")
    margin = options.get("margin_inches", .8)
    if not isinstance(margin, (int, float)) or not .5 <= margin <= 1.5:
        raise DomainError("Margins must be between 0.5 and 1.5 inches", code="INVALID_TEMPLATE")
    volume_pages = options.get("volume_pages", 0)
    if isinstance(volume_pages, bool) or not isinstance(volume_pages, int) or not 0 <= volume_pages <= 2000:
        raise DomainError("Pages per volume must be a whole number up to 2000", code="INVALID_TEMPLATE")
    for key in ("caption", "stipulations", "recording_date", "parties"):
        if not isinstance(options.get(key, ""), str) or len(options.get(key, "")) > 2000:
            raise DomainError("Invalid template text", code="INVALID_TEMPLATE")
BASE_LABELS = {
    "B1": "UFM court proceeding",
    "B2": "Deposition",
    "B3": "EUO / sworn statement",
    "B4": "Federal",
    "B5": "Plain verbatim",
}
CATALOG = {
    "V1": ("B1", "CSR"), "V2": ("B1", "court-approved transcriber"), "V3": ("B1", "none"),
    "V4": ("B2", "CSR"), "V5": ("B2", "court-approved transcriber"), "V6": ("B2", "none"),
    "V7": ("B3", "none or court-approved transcriber"), "V8": ("B4", "federal"),
    "V9": ("B5", "true"), "V10": ("B5", "clean"),
}


def resolve_template(order, *, strict=False):
    kind = str(getattr(order.transcript_type, "value", order.transcript_type))
    proceeding = order.proceeding_type
    # Older orders predate structured proceeding intake.
    if not proceeding:
        proceeding = {"texas_ufm": "hearing", "federal": "hearing", "plain_verbatim": "non_court"}.get(kind)
    invalid = (
        proceeding not in PROCEEDINGS
        or kind not in {"texas_ufm", "federal", "plain_verbatim"}
        or (kind == "plain_verbatim") != (proceeding == "non_court")
    )
    mode = str(getattr(order.verbatim_mode, "value", order.verbatim_mode))
    invalid = invalid or (kind != "plain_verbatim" and mode != "true")
    timestamp_mode = order.timestamp_mode or ("speaker_change" if order.timestamps_required else "off")
    invalid = invalid or timestamp_mode not in TIMESTAMP_MODES or order.timestamp_interval_seconds < 1
    invalid = invalid or order.template_version != 1
    if invalid and strict:
        raise DomainError("Template intake is incomplete or contradictory. Review the order settings.", code="INVALID_TEMPLATE")
    if invalid:
        return {"valid": False, "label": "Template requires admin review"}
    if kind == "plain_verbatim":
        base = "B5"
    elif kind == "federal":
        base = "B4"
    elif proceeding == "deposition":
        base = "B2"
    elif proceeding in {"euo", "sworn_statement"}:
        base = "B3"
    else:
        base = "B1"
    catalog_version = {"B1": "V3", "B2": "V6", "B3": "V7", "B4": "V8",
                       "B5": "V10" if mode == "clean" else "V9"}[base]
    options = order.template_options or {}
    if strict and kind != "plain_verbatim" and (
        options.get("font", "courier_new") != "courier_new" or options.get("margin_inches", .8) > 1.1
    ):
        raise DomainError("Court reference layouts require Courier and margins that fit 25 double-spaced lines.", code="INVALID_TEMPLATE")
    return {
        "valid": True, "base": base, "label": BASE_LABELS[base],
        "version": order.template_version, "proceeding": proceeding,
        "verbatim_mode": mode, "timestamp_mode": timestamp_mode,
        "timestamp_interval_seconds": order.timestamp_interval_seconds,
        "ruled": base in {"B1", "B2"} or (base == "B3" and options.get("b3_ruled", False)), "numbered": base != "B5",
        "initials_required": order.protect_identities or str(getattr(order.case_type, "value", order.case_type)) in {"juvenile", "parental_rights", "termination"},
        "catalog_version": catalog_version,
        "options": options,
        "certificate": False,
    }
