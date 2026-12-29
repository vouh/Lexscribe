"""Retention is preview-only unless a super admin explicitly enables configured rules."""
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict
from app.models import (
    DeliveryVersion,
    GlossaryTerm,
    LegalHold,
    MediaFile,
    OperationalSetting,
    Order,
    OrderIntake,
    RetentionRule,
    RetentionRun,
    Speaker,
    TranscriptSegment,
)
from app.models.enums import MediaKind, OrderStatus
from app.security.signing import _r2_client, r2_configured

ENABLED='retention_deletion_enabled'
def held(db,order):
    return bool(db.scalar(select(LegalHold.id).where(LegalHold.active.is_(True),((LegalHold.order_id==order.id)|(LegalHold.client_id==order.client_id)))))

def candidates(db,now=None):
    now=now or datetime.now(UTC);result=[]
    rules=list(db.scalars(select(RetentionRule).where(RetentionRule.enabled.is_(True))))
    for order in db.scalars(select(Order).where(Order.status==OrderStatus.SETTLEMENT_ELIGIBLE)):
        if held(db,order):continue
        latest=db.scalar(select(DeliveryVersion).where(DeliveryVersion.order_id==order.id).order_by(DeliveryVersion.version.desc()).limit(1))
        if latest is None or latest.pushed_at is None:continue
        moment=latest.pushed_at.replace(tzinfo=UTC) if latest.pushed_at.tzinfo is None else latest.pushed_at
        for kind in ('recording','transcript'):
            matching=[r for r in rules if r.data_type==kind and (r.client_id is None or r.client_id==order.client_id)]
            specific=[r for r in matching if r.client_id==order.client_id]
            matching=specific or matching
            # In conflicting policies the longest preservation period wins.
            days=max((r.days for r in matching),default=None)
            if kind=="transcript" and (latest.snapshot or {}).get("retention_removed"):continue
            if kind=="recording" and not db.scalar(select(MediaFile.id).where(MediaFile.order_id==order.id,MediaFile.kind==MediaKind.ORIGINAL)):continue
            if days is not None and moment+timedelta(days=days)<=now:result.append({'order_id':str(order.id),'data_type':kind,'days':days})
    return result

def preview(db):
    row=RetentionRun(mode='preview',candidates=candidates(db),deleted=[]);db.add(row);db.commit();return row

def enabled(db):
    row=db.get(OperationalSetting,ENABLED)
    return bool(row and row.value is True)

def purge(db):
    if not enabled(db):return preview(db)
    proposed=candidates(db);row=RetentionRun(mode='delete',candidates=proposed,deleted=[]);db.add(row);db.flush()
    deleted=[]
    for item in proposed:
        import uuid

        from app.models import User
        target=db.get(Order,uuid.UUID(item['order_id']))
        db.scalar(select(User).where(User.id==target.client_id).with_for_update())
        order=db.scalar(select(Order).where(Order.id==target.id).with_for_update())
        if held(db,order):continue
        if item['data_type']=='recording':
            if not r2_configured():raise Conflict('Private storage must be reachable before removing recordings')
            for media in db.scalars(select(MediaFile).where(MediaFile.order_id==order.id,MediaFile.kind==MediaKind.ORIGINAL)):
                _r2_client().delete_object(Bucket=get_settings().r2_bucket,Key=media.r2_key)
                media.kind=MediaKind.DISCARDED_UPLOAD
        else:
            for version in db.scalars(select(DeliveryVersion).where(DeliveryVersion.order_id==order.id)):
                version.pdf=version.docx=version.redacted_pdf=version.redacted_docx=None
                version.snapshot={'retention_removed':True,'source_hash':version.source_hash}
            for segment in db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id==order.id)):segment.text=''
            for speaker in db.scalars(select(Speaker).where(Speaker.order_id==order.id)):speaker.display_name=None
            for term in db.scalars(select(GlossaryTerm).where(GlossaryTerm.order_id==order.id)):db.delete(term)
            intake=db.scalar(select(OrderIntake).where(OrderIntake.order_id==order.id))
            if intake:intake.details={'retention_removed':True}
            order.protected_identities=None
            scrub_derivatives(db,order)
        deleted.append(item)
        audit.record(db,actor_id=None,action='retention.removed',entity_type='order',entity_id=order.id,meta={'data_type':item['data_type']})
    row.deleted=deleted;db.commit();return row



def scrub_derivatives(db,order):
    """Remove active-storage case payloads while preserving financial and immutable audit records."""
    from app.models import (
        AssessmentAttempt,
        AssessmentAudience,
        Assignment,
        DeliveryAttachment,
        DeliveryVolume,
        FormatReport,
        McqAssessmentSet,
        McqQuestion,
        McqResult,
        McqResultAnswer,
        OperationalIssue,
        QaReview,
        RedactionRequest,
        RevisionRequest,
        SegmentCorrection,
        SensitiveIndex,
        TranscriptionJob,
        WorkFile,
    )
    versions=list(db.scalars(select(DeliveryVersion.id).where(DeliveryVersion.order_id==order.id)))
    for attachment in db.scalars(select(DeliveryAttachment).where(DeliveryAttachment.delivery_id.in_(versions))):
        attachment.data=b"";attachment.name="Removed under retention policy";attachment.size_bytes=0
    for volume in db.scalars(select(DeliveryVolume).where(DeliveryVolume.delivery_id.in_(versions))):
        volume.pdf=volume.docx=b"";volume.redacted_pdf=volume.redacted_docx=None
    for work in db.scalars(select(WorkFile).where(WorkFile.order_id==order.id)):
        work.data=b"";work.name="Removed under retention policy";work.size_bytes=0
    segments=list(db.scalars(select(TranscriptSegment.id).where(TranscriptSegment.order_id==order.id)))
    for correction in db.scalars(select(SegmentCorrection).where(SegmentCorrection.segment_id.in_(segments))):
        correction.previous_text=correction.new_text=""
    for segment in db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id==order.id)):
        segment.flag_note=None
    for job in db.scalars(select(TranscriptionJob).where(TranscriptionJob.order_id==order.id)):
        job.source_result=job.replaced_snapshot=None;job.error=None
    for report in db.scalars(select(FormatReport).where(FormatReport.order_id==order.id)):
        report.result={"retention_removed":True}
    for request in db.scalars(select(RedactionRequest).where(RedactionRequest.order_id==order.id)):
        request.redacted_text=request.review_notes=None
    for request in db.scalars(select(RevisionRequest).where(RevisionRequest.order_id==order.id)):
        request.reason="Removed under retention policy";request.decision_notes=None
    index=db.get(SensitiveIndex,order.id)
    if index:index.entries=[]
    tasks=list(db.scalars(select(Assignment).where(Assignment.order_id==order.id)))
    for task in tasks:task.return_note=task.decline_reason=None
    for review in db.scalars(select(QaReview).where(QaReview.assignment_id.in_([t.id for t in tasks]))):review.notes=None
    for issue in db.scalars(select(OperationalIssue).where(OperationalIssue.order_id==order.id)):
        issue.description="Removed under retention policy";issue.original_snapshot={};issue.decision=None
    for audience in db.scalars(select(AssessmentAudience)):
        if str(order.id) not in audience.order_ids:continue
        assessment=db.get(McqAssessmentSet,audience.assessment_id)
        assessment.is_active=assessment.is_compulsory=False
        for q in db.scalars(select(McqQuestion).where(McqQuestion.assessment_set_id==assessment.id)):
            q.prompt="Removed under retention policy";q.options=[];q.details={}
        for attempt in db.scalars(select(AssessmentAttempt).where(AssessmentAttempt.assessment_id==assessment.id)):
            attempt.answers=attempt.segments={};attempt.question_snapshot=[]
        for result in db.scalars(select(McqResult).where(McqResult.assessment_set_id==assessment.id)):
            for answer in db.scalars(select(McqResultAnswer).where(McqResultAnswer.mcq_result_id==result.id)):
                answer.prompt_snapshot="Removed under retention policy";answer.options_snapshot=[];answer.answer_text=None
    order.template_options={"retention_removed":True}
    # Source documents, working files and old export objects also remain private until removed.
    media=list(db.scalars(select(MediaFile).where(MediaFile.order_id==order.id,MediaFile.kind.in_([MediaKind.SOURCE_TRANSCRIPT,MediaKind.WORKING,MediaKind.EXPORT,MediaKind.DELIVERY]))))
    if media and not r2_configured():raise Conflict("Private storage must be reachable before removing source documents")
    for item in media:
        _r2_client().delete_object(Bucket=get_settings().r2_bucket,Key=item.r2_key)
        item.kind=MediaKind.DISCARDED_UPLOAD
