"""Server-owned attempts, independent qualification and acknowledged training."""
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class AssessmentAttempt(IdMixin,TimestampMixin,Base):
    __tablename__="assessment_attempts"
    __table_args__=(UniqueConstraint("worker_id","assessment_id","number",name="uq_attempt_number"),)
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    assessment_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("mcq_assessment_sets.id"))
    number:Mapped[int]=mapped_column(Integer)
    started_at:Mapped[datetime]=mapped_column(DateTime(timezone=True))
    deadline:Mapped[datetime|None]=mapped_column(DateTime(timezone=True),index=True)
    submitted_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))
    answers:Mapped[dict]=mapped_column(JSON,default=dict)
    segments:Mapped[dict]=mapped_column(JSON,default=dict)
    question_snapshot:Mapped[list]=mapped_column(JSON)
    result_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("mcq_results.id"))
    restored:Mapped[bool]=mapped_column(Boolean,default=False)

class AssessmentAudience(Base):
    __tablename__='assessment_audiences'
    assessment_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('mcq_assessment_sets.id', ondelete='CASCADE'),primary_key=True)
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('users.id'),index=True)
    order_ids:Mapped[list]=mapped_column(JSON,default=list)

class QualificationRecord(IdMixin,TimestampMixin,Base):
    __tablename__="qualification_records"
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    milestone:Mapped[str]=mapped_column(String(30))
    reviewer_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))
    result_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("mcq_results.id"))
    assignment_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("assignments.id"))
    evidence:Mapped[dict]=mapped_column(JSON)

class ResourceAcknowledgement(IdMixin,TimestampMixin,Base):
    __tablename__="resource_acknowledgements"
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    resource_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("resource_notes.id"))
    snapshot_hash:Mapped[str]=mapped_column(String(64))
    snapshot:Mapped[dict]=mapped_column(JSON)

class ModuleCompletion(IdMixin,TimestampMixin,Base):
    __tablename__="module_completions"
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    module_key:Mapped[str]=mapped_column(String(100))
    evidence:Mapped[dict]=mapped_column(JSON)
    approved_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))
