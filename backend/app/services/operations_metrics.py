"""Operational measurements use their own event timestamps and the same report span."""
from statistics import mean

from sqlalchemy import func, select

from app.models import Assignment, MediaFile, OrderControl, OrderIntake, TranscriptionJob
from app.models.enums import AssignmentRole, AssignmentStatus, JobStatus, MediaKind


def figures(db, span):
    totals={"transcribed_minutes":0.0,"proofread_minutes":0.0,"ai_failed":0,"ai_correction":None,"page_difference":0}
    # Count an order once per completed role, even if it was reassigned.
    completed={}
    for task in db.scalars(select(Assignment).where(Assignment.status==AssignmentStatus.COMPLETED)):
        if task.completed_at and span.has(task.completed_at):completed[(task.order_id,task.role)]=True
    for order_id,role in completed:
        key={AssignmentRole.TRANSCRIBER:"transcribed_minutes",AssignmentRole.PROOFREADER:"proofread_minutes"}.get(role)
        if key:
            seconds=db.scalar(select(func.sum(MediaFile.duration_seconds)).where(MediaFile.order_id==order_id,MediaFile.kind==MediaKind.ORIGINAL)) or 0
            totals[key]+=seconds/60
    correction=[]
    for job in db.scalars(select(TranscriptionJob)):
        if not span.has(job.updated_at or job.created_at):continue
        totals["ai_failed"]+=job.status==JobStatus.FAILED
        if job.ai_correction_rate is not None:correction.append(float(job.ai_correction_rate)*100)
    totals["ai_correction"]=mean(correction) if correction else None
    for control,intake in db.execute(select(OrderControl,OrderIntake).join(OrderIntake,OrderIntake.order_id==OrderControl.order_id)):
        if span.has(control.updated_at or control.created_at) and control.final_page_count is not None and intake.details.get("estimated_pages"):
            totals["page_difference"]+=max(0,control.final_page_count-int(intake.details["estimated_pages"]))
    return totals
