"""Apply a catalog template (V1 to V10) to a finished transcript.

The approved words never change: applying a template lays them out again and saves the result as a new version, which the
client sees once it is pushed. Applying again before pushing replaces that version instead of adding another.
"""

import base64
import hashlib
import re
from dataclasses import dataclass

from sqlalchemy import delete, func, select

from app import audit
from app.core.errors import Conflict
from app.documents import formal, formal_files
from app.documents.formal import Turn
from app.documents.layout import display_text
from app.models import MediaFile
from app.models.enums import MediaKind
from app.models.production import DeliveryAttachment, DeliveryVersion, DeliveryVolume
from app.repositories import transcripts as repo
from app.rules.templates import resolve_template

MAX_PREVIEW = 14
FILES = ("pdf", "docx", "redacted_pdf", "redacted_docx")


@dataclass
class Source:
    version: DeliveryVersion
    turns: list[Turn]
    left_out: list[str]
    tagged: bool  # still carries the sensitive-data tags a redacted copy needs


def segment_turns(segments, speakers) -> list[Turn]:
    out = []
    for s in segments:
        text = s.text or ""
        flat = re.sub(r"\s+", " ", text).strip()
        kind = "action" if s.segment_type == "action" or re.fullmatch(r"\([^()]{3,}\)", flat) else "dialogue"
        if kind == "dialogue" and formal._HEADING.match(flat):
            kind = "heading"
        elif kind == "dialogue" and formal._BY.match(flat):
            kind = "by"
        plain = kind != "dialogue"
        out.append(Turn(flat if plain else text, speaker=None if plain else speakers.get(s.speaker_id),
                        role=s.dialogue_role if s.dialogue_role in {"Q", "A"} and not plain else None, kind=kind, ms=s.start_ms))  # fmt: skip
    return out


def _identities(order) -> dict:
    template = resolve_template(order)
    return (order.protected_identities or {}) if template.get("initials_required") else {}


def _source(db, order) -> Source:
    """The words the admin approved, from the newest version that is not itself a re-formatted copy."""
    rows = db.execute(
        select(DeliveryVersion.id, DeliveryVersion.artifacts)
        .where(DeliveryVersion.order_id == order.id)
        .order_by(DeliveryVersion.version.desc())
    ).all()
    found = next((r.id for r in rows if "reformats" not in (r.artifacts or {})), None)
    if found is None:
        raise Conflict("Approve the finished transcript first, then apply a template.", code="NO_TRANSCRIPT")
    version = db.get(DeliveryVersion, found)
    if version.snapshot.get("document_work"):
        kind = "docx" if version.docx else "pdf"
        turns, left_out = formal_files.read_turns(kind, getattr(version, kind))
        return Source(version, turns, left_out, False)
    frozen = version.snapshot.get("transcript") or []
    speakers = {s.id: s.display_name or f"Speaker {s.label}" for s in repo.speakers_for_order(db, order.id)}
    segments, identities = repo.segments_for_order(db, order.id), _identities(order)
    now = [
        (display_text(speakers.get(s.speaker_id, ""), identities=identities) if s.segment_type == "dialogue" else None,
         display_text(s.text, identities=identities))
        for s in segments
    ]  # fmt: skip
    if now == [(t["speaker"], t["text"]) for t in frozen]:
        return Source(version, segment_turns(segments, speakers), [], True)
    # Someone is editing the transcript again. The approved words are the ones to format.
    turns = [Turn(t["text"], speaker=t["speaker"] or None, kind="dialogue" if t["speaker"] is not None else "action", ms=t["start_ms"]) for t in frozen]
    return Source(version, turns, [], False)


def recommended(order) -> str:
    base = resolve_template(order).get("base", "B1")
    certified = order.certification_required
    clean = str(getattr(order.verbatim_mode, "value", order.verbatim_mode)) == "clean"
    return {"B1": "V2" if certified else "V3", "B2": "V5" if certified else "V6", "B3": "V7", "B4": "V8", "B5": "V10" if clean else "V9"}[base]


def _start(db, order, turns) -> dict:
    """What the order and the transcript already tell us. Anything unsure stays empty for the admin."""
    options, talk = order.template_options or {}, [t for t in turns if t.kind == "dialogue"]
    text = " ".join(display_text(t.text) for t in turns[:80])
    facts = {"method": "Digital audio recording", "stipulations": options.get("stipulations", ""),
             "certificate": "transcriber" if order.certification_required else "none"}  # fmt: skip
    names = options.get("parties") or order.matter_name or ""
    if len(parts := re.split(r"\s+(?:v|vs)\.?\s+", names, maxsplit=1, flags=re.IGNORECASE)) == 2:
        facts.update(plaintiff=parts[0].strip(), defendant=parts[1].strip())
    if m := re.search(r"\b(?:cause|case|civil action|criminal action)\s+(?:no\.?|number)\s*([A-Z0-9][\w-]*\d[\w-]*)", text, re.IGNORECASE):
        facts["cause_no"] = m[1]
    if m := re.search(r"\bclaim\s+(?:no\.?|number)\s*([A-Z0-9][\w-]*\d[\w-]*)", text, re.IGNORECASE):
        facts["claim_no"] = m[1]
    recorded = str(options.get("recording_date") or "")
    facts["date"] = recorded if re.fullmatch(r"\d{4}-\d\d-\d\d", recorded) else ""
    title = {"hearing": "Hearing", "trial": "Trial", "motion": "Motion hearing", "euo": "Examination under oath",
             "sworn_statement": "Recorded sworn statement"}.get(order.proceeding_type or "")  # fmt: skip
    facts["title"] = options.get("caption") or title or (order.matter_name or "" if recommended(order) in {"V9", "V10"} else "")
    speakers = list(dict.fromkeys(t.speaker for t in talk if t.speaker))
    answers = [t.speaker for t in talk if t.role == "A" and t.speaker]
    witness = answers[0] if answers else next((n for n in speakers if formal._GENERIC.match(n) and not n.upper().startswith("SPEAKER")), "")
    facts["witness_speaker"] = witness
    facts["witness"] = "" if formal._GENERIC.match(witness or "THE WITNESS") else witness
    facts["sworn"] = bool(re.search(r"\b(?:duly|was|been)\s+(?:first\s+)?(?:duly\s+)?sworn\b", text, re.IGNORECASE))
    facts["appearances"] = [
        {"side": "", "text": n} for n in speakers if re.match(r"(?:MR|MS|MRS|MISS)\b", n, re.IGNORECASE) and n != witness
    ][:8]
    seconds = db.scalar(
        select(func.sum(MediaFile.duration_seconds)).where(MediaFile.order_id == order.id, MediaFile.kind == MediaKind.ORIGINAL)
    )
    if seconds:
        facts["recording_length"] = formal.clock(int(seconds) * 1000)
    found = {}
    for t in turns:
        for m in formal._EXHIBIT.finditer(display_text(t.text)):
            found.setdefault(m[1], None)
    facts["exhibits"] = "\n".join(f"{n} = " for n in found)
    return formal.clean_details(facts)


def state(db, order) -> dict:
    source = _source(db, order)
    template = resolve_template(order)
    newest = db.scalar(select(DeliveryVersion.snapshot).where(DeliveryVersion.order_id == order.id).order_by(DeliveryVersion.version.desc()).limit(1))
    applied = (newest or {}).get("format")
    start = _start(db, order, source.turns)
    return {
        "templates": [
            {"key": key, "name": name, "group": formal.BASES[base][0], "used_for": formal.BASES[base][1], "base": base,
             "fields": formal.fields_for(key)}
            for key, (base, _, name) in formal.VERSIONS.items()
        ],
        "recommended": recommended(order),
        "applied": applied["version"] if applied else None,
        "settings": applied
        or {
            "version": recommended(order), "details": start, "stamps": template.get("timestamp_mode", "off"),
            "interval": order.timestamp_interval_seconds, "reference_pages": True, "headings": True,
        },
        "speakers": list(dict.fromkeys(t.speaker for t in source.turns if t.speaker)),
        "stipulation": formal.STIPULATION,
        "left_out": source.left_out[:60],
        "redacted": source.version.redacted_pdf is not None,
        "initials": bool(template.get("initials_required")),
    }  # fmt: skip


def _build(db, order, turns, settings, *, redacted=False) -> dict:
    options = order.template_options or {}
    signed = None
    if order.certification_required:
        from app.services.certification import lines

        if formal.VERSIONS[settings["version"]][0] == "B5":
            raise Conflict("Plain verbatim cannot be certified. Choose a court template.")
        if settings["version"] in {"V1","V4"}:
            from app.services.certification import valid
            certificate=valid(db,order)
            if certificate is None or certificate.snapshot.get("kind")!="texas_csr":
                raise Conflict("The stenographic template requires an independent Texas CSR certificate")
        signed = lines(db, order)
    # Only a signed certificate may say the transcript is certified. V7's own choice of one stays off.
    if settings["version"] in {"V1", "V2", "V4", "V5"} and not order.certification_required:
        raise Conflict("Enable and complete certification before choosing a certified template")
    details = {**(settings.get("details") or {}), "certificate": "none"}
    return formal.build(
        turns, settings["version"], details, stamps=settings.get("stamps", "off"),
        interval=settings.get("interval") or 60, identities=_identities(order), redacted=redacted,
        glossary=repo.glossary_for_order(db, order.id), reference_pages=settings.get("reference_pages", True),
        headings=settings.get("headings", True), volume_pages=options.get("volume_pages", 0),
        matter=order.matter_name or order.reference, signed=signed, suppress_unsigned_certificate=True,
    )  # fmt: skip


def preview(db, order, settings) -> dict:
    built = _build(db, order, _source(db, order).turns, settings)
    pages, shown, words = built["pages"], [], 0
    for page in pages:
        if page.kind in {"body", "plain"}:
            words += 1
            if words > 4:
                continue
        shown.append(page)
    shown = shown[:MAX_PREVIEW]
    pictures = formal_files.pictures(shown)
    return {
        "pages": [{"number": page.number, "image": "data:image/png;base64," + base64.b64encode(png).decode()} for page, png in zip(shown, pictures, strict=True)],
        "total": len(pages),
        "missing": [formal.FIELD_LABELS[key] for key in built["missing"]],
    }  # fmt: skip


def render(db, order, turns, settings, *, redacted: bool) -> dict:
    """The files, volumes and sensitive-data index of a transcript in the chosen template."""
    built = _build(db, order, turns, settings)
    copy = _build(db, order, turns, settings, redacted=True) if redacted else None
    if copy and (len(copy["pages"]), len(copy["volumes"])) != (len(built["pages"]), len(built["volumes"])):
        raise Conflict("The redacted copy does not break at the same pages as the original")
    pdf, docx = formal_files.to_pdf, formal_files.to_docx
    files = {"pdf": pdf(built["pages"]), "docx": docx(built["pages"])}
    if copy:
        files.update(redacted_pdf=pdf(copy["pages"]), redacted_docx=docx(copy["pages"]))
    volumes = []
    for i, part in enumerate(built["volumes"]):
        red = copy["volumes"][i]["pages"] if copy else None
        volumes.append({"number": part["number"], "first_page": part["first_page"], "last_page": part["last_page"],
                        "pdf": pdf(part["pages"]), "docx": docx(part["pages"]),
                        "redacted_pdf": pdf(red) if red else None, "redacted_docx": docx(red) if red else None})  # fmt: skip
    return {"files": files, "volumes": volumes, "sensitive_index": built["sensitive_index"]}


def _settings(settings) -> dict:
    return {**settings, "details": formal.clean_details(settings.get("details"))}


def last_applied(db, order) -> dict | None:
    """The template in use, so a corrected transcript comes out in the same one."""
    snapshot = db.scalar(
        select(DeliveryVersion.snapshot).where(DeliveryVersion.order_id == order.id).order_by(DeliveryVersion.version.desc()).limit(1)
    )
    return (snapshot or {}).get("format")


def wording(snapshot, version):
    """The on-screen transcript matches the file: clean verbatim is tidied there too."""
    if version != "V10":
        return snapshot.get("transcript", [])
    return [{**t, "text": tidied} for t in snapshot.get("transcript", []) if (tidied := formal.tidy(t["text"]))]


def apply(db, admin, order, settings) -> DeliveryVersion:
    settings = _settings(settings)
    source = _source(db, order)
    if resolve_template(order).get("initials_required") and order.protected_identities is None:
        raise Conflict("Confirm the protected names on this order first", code="IDENTITY_REVIEW_REQUIRED")
    redacted = source.version.redacted_pdf is not None
    if redacted and not source.tagged:
        raise Conflict("The transcript is being changed. Approve it again first, so its redacted copy stays correct.", code="REDACTION_REVIEW_REQUIRED")
    made = render(db, order, source.turns, settings, redacted=redacted)
    hashes = {name: hashlib.sha256(data).hexdigest() for name, data in made["files"].items()}
    artifacts = {**hashes, "template": settings["version"], "reformats": source.version.version}
    snapshot = {**source.version.snapshot, "format": settings, "sensitive_index": made["sensitive_index"],
                "transcript": wording(source.version.snapshot, settings["version"])}  # fmt: skip
    newest = db.scalar(select(DeliveryVersion).where(DeliveryVersion.order_id == order.id).order_by(DeliveryVersion.version.desc()).limit(1))
    version = newest
    if newest.pushed_at is not None or (newest.artifacts or {}).get("reformats") != source.version.version:
        version = DeliveryVersion(order_id=order.id, version=newest.version + 1, source_hash=source.version.source_hash,
                                  snapshot=snapshot, artifacts=artifacts, approved_by=admin.id)  # fmt: skip
        db.add(version)
        db.flush()
        for a in db.scalars(select(DeliveryAttachment).where(DeliveryAttachment.delivery_id == newest.id).order_by(DeliveryAttachment.created_at)):
            db.add(DeliveryAttachment(delivery_id=version.id, name=a.name, size_bytes=a.size_bytes, checksum=a.checksum, data=a.data, added_by=a.added_by))
    for name in FILES:
        setattr(version, name, made["files"].get(name))
    version.snapshot, version.artifacts, version.approved_by = snapshot, artifacts, admin.id
    db.execute(delete(DeliveryVolume).where(DeliveryVolume.delivery_id == version.id))
    db.add_all(DeliveryVolume(delivery_id=version.id, **volume) for volume in made["volumes"])
    audit.record(db, actor_id=admin.id, action="delivery.formatted", entity_type="order", entity_id=order.id,
                 meta={"version": version.version, "format": settings["version"], "checksums": hashes})  # fmt: skip
    db.commit()
    return version
