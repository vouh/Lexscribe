"""Tag harvester: inline {{SENS:TYPE}} markers → sensitive_tags rows + the sensitive-data index.

Tagging never removes words (flag, don't delete). The index is always written, and an order with no
tags gets an index affirmatively marked empty (Functional Spec §7).
"""

import re
import uuid
from collections.abc import Sequence

from sqlalchemy.orm import Session

from app.models import SensitiveIndex, SensitiveTag, TranscriptSegment
from app.models.enums import SensitiveTagType
from app.repositories import transcripts as transcripts_repo

TAG_PATTERN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}")
SPAN_PATTERN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}([\s\S]*?)\{\{/SENS\}\}")
_VALID = {t.value for t in SensitiveTagType}


def find_tags(text: str) -> list[tuple[SensitiveTagType, int]]:
    """Return (type, char_offset) for each marker. Raises ValueError on an unknown type code."""
    found = []
    for m in TAG_PATTERN.finditer(text):
        code = m.group(1)
        if code not in _VALID:
            raise ValueError(f"Unknown sensitive tag type: {code}")
        found.append((SensitiveTagType(code), m.start()))
    return found


def invalid_tag_codes(text: str) -> list[str]:
    return [m.group(1) for m in TAG_PATTERN.finditer(text) if m.group(1) not in _VALID]


def harvest(
    db: Session, *, order_id: uuid.UUID, segments: Sequence[TranscriptSegment], actor_id: uuid.UUID
) -> SensitiveIndex:
    """Rebuild the order's tags and index from the current segment text (idempotent)."""
    transcripts_repo.clear_tags(db, order_id)

    entries: list[dict] = []
    from app.models import Order
    from app.documents.layout import paginate
    order = db.get(Order, order_id)
    speakers = {s.id: s.display_name or f"Speaker {s.label}" for s in transcripts_repo.speakers_for_order(db, order_id)}
    layout = paginate(order, sorted(segments, key=lambda s: (s.start_ms, s.segment_index)), speakers,
                      transcripts_repo.glossary_for_order(db, order_id))
    locations = iter(layout["sensitive_index"])
    for seg in sorted(segments, key=lambda s: (s.start_ms, s.segment_index)):
        for tag_type, offset in find_tags(seg.text):
            location = next(locations, {})
            db.add(
                SensitiveTag(
                    order_id=order_id,
                    segment_id=seg.id,
                    tag_type=tag_type,
                    char_offset=offset,
                    created_by=actor_id,
                )
            )
            entries.append(
                {
                    "segment_id": str(seg.id),
                    "segment_index": seg.segment_index,
                    "start_ms": seg.start_ms,
                    "tag_type": tag_type.value,
                    "char_offset": offset,
                    "span_start": offset + len(f"{{{{SENS:{tag_type.value}}}}}"),
                    "span_end": span.end(2) if (span := SPAN_PATTERN.match(seg.text, offset)) else None,
                    "page": location.get("page"),
                    "line": location.get("line"),
                }
            )

    index = db.get(SensitiveIndex, order_id)
    if index is None:
        index = SensitiveIndex(order_id=order_id, is_empty=not entries, entries=entries, harvested_by=actor_id)
        db.add(index)
    else:
        index.is_empty = not entries
        index.entries = entries
        index.harvested_by = actor_id
    return index
