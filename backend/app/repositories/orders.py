"""Orders and their media files."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import MediaFile, Order
from app.models.enums import MediaKind


def count_all(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Order)) or 0


def audio_seconds(db: Session, order_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Total duration of each order's original recordings."""
    if not order_ids:
        return {}
    rows = db.execute(
        select(MediaFile.order_id, func.coalesce(func.sum(MediaFile.duration_seconds), 0))
        .where(MediaFile.order_id.in_(order_ids), MediaFile.kind == MediaKind.ORIGINAL)
        .group_by(MediaFile.order_id)
    )
    return {oid: int(total) for oid, total in rows}


def latest_original_media(db: Session, order_id: uuid.UUID) -> MediaFile | None:
    return db.scalar(
        select(MediaFile)
        .where(MediaFile.order_id == order_id, MediaFile.kind == MediaKind.ORIGINAL)
        .order_by(MediaFile.version.desc())
    )


def original_recordings(db: Session, order_id: uuid.UUID) -> list[MediaFile]:
    return list(db.scalars(select(MediaFile).where(MediaFile.order_id == order_id, MediaFile.kind == MediaKind.ORIGINAL)
                           .order_by(MediaFile.version, MediaFile.created_at, MediaFile.id)))
