"""Certification stays blocked until approved wording and an independent credential exist."""
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, Forbidden, NotFound
from app.models import (
    Assignment,
    CertificateWording,
    CertifierCredential,
    QaReview,
    TranscriptCertificate,
)
from app.models.enums import AssignmentRole, AssignmentStatus, QaOutcome, TranscriptType
from app.services.redaction_workflow import current_hash

KINDS={"texas_csr","court_approved","federal"}
def kinds(order):return {"federal"} if order.transcript_type==TranscriptType.FEDERAL else {"texas_csr","court_approved"}
def credentials(db,worker_id,order=None):
    return list(db.scalars(select(CertifierCredential).where(CertifierCredential.worker_id==worker_id,CertifierCredential.verified.is_(True),CertifierCredential.expires_on>=datetime.now(UTC).date(),CertifierCredential.kind.in_(kinds(order) if order else KINDS))))

def qa_passed(db,order):
    review=db.scalar(select(QaReview).join(Assignment,Assignment.id==QaReview.assignment_id).where(Assignment.order_id==order.id).order_by(QaReview.created_at.desc(),QaReview.id.desc()).limit(1))
    if not review or review.outcome!=QaOutcome.PASS or review.source_hash!=current_hash(db,order):raise Conflict("A current passing independent QA review is required")
    transcribed=db.scalar(select(Assignment.id).where(Assignment.order_id==order.id,Assignment.worker_id==review.reviewer_id,Assignment.role==AssignmentRole.TRANSCRIBER))
    if transcribed:raise Conflict("QA must be independent of transcription")

def ensure_task(db,order):
    if not order.certification_required:return None
    if order.transcript_type==TranscriptType.PLAIN_VERBATIM:raise Conflict("Plain verbatim cannot be certified")
    qa_passed(db,order)
    task=db.scalar(select(Assignment).where(Assignment.order_id==order.id,Assignment.role==AssignmentRole.CERTIFIER,Assignment.status!=AssignmentStatus.DECLINED).with_for_update())
    if task is None:
        task=Assignment(order_id=order.id,role=AssignmentRole.CERTIFIER,status=AssignmentStatus.OFFERED,published=True,due_at=datetime.now(UTC)+timedelta(days=1),estimated_pay=0,pay_currency="USD")
        db.add(task);db.flush()
        audit.record(db,actor_id=None,action="certification.task_created",entity_type="assignment",entity_id=task.id)
    return task

def sign(db,expert,assignment_id,body):
    task=db.scalar(select(Assignment).where(Assignment.id==assignment_id).with_for_update())
    if not task or task.worker_id!=expert.id or task.role!=AssignmentRole.CERTIFIER:raise NotFound("Certification task not found")
    if task.status not in {AssignmentStatus.IN_PROGRESS,AssignmentStatus.COMPLETED}:raise Conflict("Start the certification task first")
    order=task.order
    if not order.certification_required or order.transcript_type==TranscriptType.PLAIN_VERBATIM:raise Conflict("This order is not eligible for certification")
    if db.scalar(select(Assignment.id).where(Assignment.order_id==order.id,Assignment.worker_id==expert.id,Assignment.role==AssignmentRole.TRANSCRIBER)):raise Forbidden("A transcriber cannot certify their own work")
    qa_passed(db,order)
    credential=next((c for c in credentials(db,expert.id,order) if c.id==body.credential_id),None)
    if credential is None:raise Conflict("A verified unexpired credential is required")
    wording=db.scalar(select(CertificateWording).where(CertificateWording.kind==credential.kind).order_by(CertificateWording.created_at.desc(),CertificateWording.id.desc()).limit(1))
    if wording is None:raise Conflict("A super admin must approve certificate wording for this credential first",code="CERTIFICATE_WORDING_REQUIRED")
    source=current_hash(db,order)
    old=db.scalar(select(TranscriptCertificate).where(TranscriptCertificate.assignment_id==task.id,TranscriptCertificate.source_hash==source))
    if old:return old
    row=TranscriptCertificate(order_id=order.id,assignment_id=task.id,signed_by=expert.id,credential_id=credential.id,wording_id=wording.id,source_hash=source,signature=body.signature,signed_at=datetime.now(UTC),snapshot={"wording":wording.wording,"kind":credential.kind,"credential_number":credential.number,"expires_on":credential.expires_on.isoformat(),"certifier":expert.full_name})
    db.add(row);task.status=AssignmentStatus.COMPLETED;task.completed_at=datetime.now(UTC)
    audit.record(db,actor_id=expert.id,action="certification.signed",entity_type="order",entity_id=order.id,meta={"certifier":expert.full_name,"source_hash":source})
    db.commit();return row

def valid(db,order):
    row=db.scalar(select(TranscriptCertificate).where(TranscriptCertificate.order_id==order.id,TranscriptCertificate.source_hash==current_hash(db,order)).order_by(TranscriptCertificate.signed_at.desc()).limit(1))
    if row and any(c.id==row.credential_id for c in credentials(db,row.signed_by,order)):return row
    return None

def require(db,order):
    if order.certification_required and not valid(db,order):raise Conflict("A valid independent certificate for this transcript is required",code="CERTIFICATE_REQUIRED")

def lines(db,order):
    if not order.certification_required:return []
    row=valid(db,order)
    if row is None:raise Conflict("A current certificate is required")
    return [*row.snapshot["wording"].splitlines(),"",row.snapshot["certifier"],row.signature,f"{row.snapshot['kind'].replace('_',' ')} · {row.snapshot['credential_number']}",row.signed_at.isoformat(),"Transcript SHA-256:",row.source_hash]
