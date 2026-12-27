"""Transcript segments, speakers, glossary terms and sensitive tags."""

import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import GlossaryTerm, SensitiveTag, Speaker, TranscriptSegment
from app.models.enums import SegmentReviewStatus


def segments_for_order(db: Session, order_id: uuid.UUID) -> list[TranscriptSegment]:
    return list(
        db.scalars(
            select(TranscriptSegment)
            .where(TranscriptSegment.order_id == order_id)
            .order_by(TranscriptSegment.start_ms, TranscriptSegment.segment_index)
        )
    )


def order_has_segments(db: Session, order_id: uuid.UUID) -> bool:
    return db.scalar(select(TranscriptSegment.id).where(TranscriptSegment.order_id == order_id).limit(1)) is not None


def next_segment_index(db: Session, order_id: uuid.UUID) -> int:
    return db.scalar(
        select(func.coalesce(func.max(TranscriptSegment.segment_index), -1) + 1).where(
            TranscriptSegment.order_id == order_id
        )
    )


def low_confidence_counts(db: Session, order_ids: Sequence[uuid.UUID], threshold: float) -> dict[uuid.UUID, int]:
    """Unchecked AI segments below the confidence threshold, per order."""
    if not order_ids:
        return {}
    rows = db.execute(
        select(TranscriptSegment.order_id, func.count())
        .where(
            TranscriptSegment.order_id.in_(order_ids),
            TranscriptSegment.confidence.is_not(None),
            TranscriptSegment.confidence < threshold,
            TranscriptSegment.review_status == SegmentReviewStatus.PENDING,
        )
        .group_by(TranscriptSegment.order_id)
    )
    return {oid: int(n) for oid, n in rows}


def speakers_for_order(db: Session, order_id: uuid.UUID) -> list[Speaker]:
    return list(db.scalars(select(Speaker).where(Speaker.order_id == order_id).order_by(Speaker.label)))


def speaker_label_taken(db: Session, order_id: uuid.UUID, label: str) -> bool:
    return db.scalar(select(Speaker.id).where(Speaker.order_id == order_id, Speaker.label == label)) is not None


def glossary_for_order(db: Session, order_id: uuid.UUID) -> list[GlossaryTerm]:
    return list(db.scalars(select(GlossaryTerm).where(GlossaryTerm.order_id == order_id).order_by(GlossaryTerm.term)))


def orders_with_tags(db: Session, order_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    if not order_ids:
        return set()
    return set(db.scalars(select(SensitiveTag.order_id).where(SensitiveTag.order_id.in_(order_ids)).distinct()))


def clear_tags(db: Session, order_id: uuid.UUID) -> None:
    db.execute(delete(SensitiveTag).where(SensitiveTag.order_id == order_id))
