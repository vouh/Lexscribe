"""Four evidence-backed milestones; existing approved experts remain approved."""
import hashlib
import json
from datetime import UTC, datetime

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, Forbidden, NotFound
from app.models import (
    Assignment,
    McqResult,
    QualificationRecord,
    ResourceAcknowledgement,
    ResourceNote,
)
from app.models.enums import AssignmentStatus
from app.services import certification

STEPS=("theory","manual_practical","assisted_practical","supervised")
def blockers(profile,supervised=False):
    if profile.previously_approved:return []
    needed=STEPS[:3] if supervised else STEPS
    return [f"Complete {step.replace('_',' ')} qualification" for step in needed if step not in (profile.qualification or {})]

def approve(db,admin,worker,body):
    if admin.id==worker.id:raise Forbidden("Qualification requires an independent reviewer")
    profile=worker.worker_profile
    if profile is None:raise NotFound("Expert profile not found")
    if body.milestone not in STEPS:raise Conflict("Choose a qualification milestone")
    if body.milestone!="theory":
        previous=STEPS[:STEPS.index(body.milestone)]
        if any(step not in (profile.qualification or {}) for step in previous):raise Conflict("Complete earlier qualification steps first")
    evidence={"notes":body.evidence,"reviewer":str(admin.id),"at":datetime.now(UTC).isoformat()}
    if body.milestone=="supervised":
        task=db.get(Assignment,body.assignment_id)
        if not task or task.worker_id!=worker.id or not task.supervised or task.status not in {AssignmentStatus.SUBMITTED_QA,AssignmentStatus.COMPLETED}:raise Conflict("Submit the assigned supervised task first")
        certification.qa_passed(db,task.order);evidence["assignment_id"]=str(task.id)
    else:
        result=db.get(McqResult,body.result_id)
        if not result or result.worker_id!=worker.id or not result.passed or result.status!="graded":raise Conflict("A passed marked assessment for this expert is required")
        if body.milestone=="theory" and result.assessment_type!="mcq":raise Conflict("Theory requires a multiple-choice result")
        if body.milestone.endswith("practical"):
            if result.assessment_type!="audio":raise Conflict("Use a marked audio practical")
            if len((result.grading_snapshot or {}).get("rubric", {})) != 5 or (result.grading_snapshot or {}).get("critical_findings"):
                raise Conflict("The practical needs its five-part rubric and no critical findings")
            modes={(a.details_snapshot or {}).get("practical_mode","manual") for a in result.answers}
            expected="manual" if body.milestone=="manual_practical" else "assisted"
            if modes!={expected}:raise Conflict(f"This result is not a {expected} practical")
        evidence["result_id"]=str(result.id);evidence["score"]=str(result.score_pct)
    db.add(QualificationRecord(worker_id=worker.id,milestone=body.milestone,reviewer_id=admin.id,result_id=body.result_id,assignment_id=body.assignment_id,evidence=evidence))
    profile.qualification={**(profile.qualification or {}),body.milestone:evidence}
    if body.milestone=="theory":profile.onboarding_test_passed_at=datetime.now(UTC)
    audit.record(db,actor_id=admin.id,action="qualification.approved",entity_type="user",entity_id=worker.id,meta={"name":worker.full_name,"milestone":body.milestone})
    db.commit();return {"previously_approved":profile.previously_approved,"milestones":profile.qualification}

def fingerprint(note):
    snapshot={"title":note.title,"body":note.body,"attachment_checksum":note.attachment_checksum if hasattr(note,"attachment_checksum") else None}
    return hashlib.sha256(json.dumps(snapshot,sort_keys=True).encode()).hexdigest(),snapshot

def acknowledgement_blockers(db,user):
    reasons=[]
    for note in db.scalars(select(ResourceNote).where(ResourceNote.audience=="worker",ResourceNote.is_published.is_(True),ResourceNote.requires_acknowledgement.is_(True))):
        digest,_=fingerprint(note)
        if not db.scalar(select(ResourceAcknowledgement.id).where(ResourceAcknowledgement.worker_id==user.id,ResourceAcknowledgement.resource_id==note.id,ResourceAcknowledgement.snapshot_hash==digest)):
            reasons.append(f"Acknowledge {note.title}")
    return reasons
