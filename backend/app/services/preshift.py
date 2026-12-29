"""Private pre-shift questions from assigned glossaries and the active rubric."""
from datetime import UTC, datetime

from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.documents.layout import display_text
from app.models import AssessmentAudience, Assignment, GlossaryTerm, McqAssessmentSet, McqQuestion
from app.models.enums import AssignmentStatus


def permitted(db,expert,set_id):
    audience=db.get(AssessmentAudience,set_id)
    if audience is None:return True
    if audience.worker_id!=expert.id:return False
    assigned={str(a.order_id) for a in db.scalars(select(Assignment).where(Assignment.worker_id==expert.id,Assignment.status.in_([AssignmentStatus.OFFERED,AssignmentStatus.IN_PROGRESS,AssignmentStatus.RETURNED])))}
    return set(audience.order_ids)<=assigned

def generate(db,admin,expert):
    jobs=list(db.scalars(select(Assignment).where(Assignment.worker_id==expert.id,Assignment.status.in_([AssignmentStatus.OFFERED,AssignmentStatus.IN_PROGRESS,AssignmentStatus.RETURNED])).order_by(Assignment.due_at)))
    terms=[]
    for job in jobs:
        for term in db.scalars(select(GlossaryTerm).where(GlossaryTerm.order_id==job.order_id)):
            text=display_text(term.term,identities=job.order.protected_identities or {})
            if text not in terms:terms.append(text)
    questions=[]
    for text in terms[:3]:
        options=[{'key':'A','label':text},{'key':'B','label':text+'x'},{'key':'C','label':text[:-1]+'z'}]
        if len({o['label'] for o in options})<3:continue
        questions.append(('Which spelling is in your assigned task glossary?',options,'A',False))
    questions.extend([
        ('What should you do with an uncertain word?',[{'key':'A','label':'Guess a plausible word'},{'key':'B','label':'Flag the uncertainty and verify it against the recording'}],'B',True),
        (f'Under rubric {get_settings().qa_rubric_version}, when is a transcript ready for independent review?',[{'key':'A','label':'After every segment and its timing have been checked against the recording'},{'key':'B','label':'As soon as a draft has been generated'}],'A',True),
    ])
    # Supersede only this expert's generated pre-shift; old attempts remain immutable.
    for previous in db.scalars(select(McqAssessmentSet).join(AssessmentAudience, AssessmentAudience.assessment_id==McqAssessmentSet.id).where(AssessmentAudience.worker_id==expert.id, McqAssessmentSet.category=='preshift')):
        previous.is_active=False
        previous.is_compulsory=False
    row=McqAssessmentSet(title=f'Pre-shift · {datetime.now(UTC):%b %d, %Y}',category='preshift',assessment_type='mcq',passing_score_pct=80,is_timed=True,time_limit_minutes=15,is_active=True,is_compulsory=True,allow_retakes=True,max_attempts=2,created_by=admin.id)
    db.add(row);db.flush();db.add(AssessmentAudience(assessment_id=row.id,worker_id=expert.id,order_ids=list({str(a.order_id) for a in jobs})))
    from decimal import Decimal
    share=(Decimal(100)/len(questions)).quantize(Decimal('.01'))
    for n,(prompt,options,correct,critical) in enumerate(questions):
        marks=share if n<len(questions)-1 else Decimal(100)-share*(len(questions)-1)
        db.add(McqQuestion(assessment_set_id=row.id,prompt=prompt,options=options,correct_option_key=correct,marks=marks,sort_order=n,details={'critical':critical,'rubric_version':get_settings().qa_rubric_version}))
    audit.record(db,actor_id=admin.id,action='assessment.preshift_generated',entity_type='assessment',entity_id=row.id,meta={'expert':expert.full_name})
    db.commit();return {'id':str(row.id),'questions':len(questions)}
