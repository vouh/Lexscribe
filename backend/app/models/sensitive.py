"""F · Sensitive data tags and the harvested index."""

import uuid

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import SensitiveTagType


class SensitiveTag(IdMixin, TimestampMixin, Base):
    __tablename__ = "sensitive_tags"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    segment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("transcript_segments.id"))
    tag_type: Mapped[SensitiveTagType] = mapped_column(enum_column(SensitiveTagType))
    # Character offset inside the segment text; page/line are filled by the document renderer.
    char_offset: Mapped[int] = mapped_column(Integer)
    page: Mapped[int | None] = mapped_column(Integer)
    line: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))


class SensitiveIndex(TimestampMixin, Base):
    __tablename__ = "sensitive_index"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), primary_key=True)
    # "None found" is an affirmative, recorded result, never a skipped step.
    is_empty: Mapped[bool] = mapped_column(Boolean)
    entries: Mapped[list[dict]] = mapped_column(JSON, default=list)
    harvested_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
