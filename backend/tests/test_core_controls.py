"""Regression boundaries for release, certification, private training and retention."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.core.errors import Conflict
from app.models import (
    CertificateWording,
    CertifierCredential,
    DeliveryVersion,
    LegalHold,
    McqAssessmentSet,
    McqQuestion,
    OrderControl,
    PageCharge,
    QaReview,
    Quote,
    RetentionRule,
    TranscriptCertificate,
)
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, QaOutcome, UserRole
from app.services import assessment_attempts, certification, order_controls, preshift, retention, stages
from app.services.redaction_workflow import current_hash
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for


def test_page_overrun_separate_invoice_and_all_release_paths(db):
    admin = make_worker(db, role=UserRole.ADMIN)
    order = make_order(db)
    quote = Quote(order_id=order.id, amount=75, currency="USD", payment_status="paid", payment_plan="split", expires_at=datetime.now(UTC)+timedelta(days=10), breakdown={"reviewed": True})
    db.add(quote); db.flush(); order.accepted_quote_id=quote.id
    db.add(OrderControl(order_id=order.id,page_cap=2,extra_page_rate=Decimal("3.00")))
    db.add(DeliveryVersion(order_id=order.id,version=1,source_hash="old",snapshot={},artifacts={},approved_by=admin.id))
    db.commit()
    order_controls.record_pages(db,admin,order,4)
    charge=db.scalar(select(PageCharge).where(PageCharge.order_id==order.id))
    assert charge.amount==6 and quote.amount==75
    assert order_controls.page_blocker(db,order)
    with pytest.raises(Conflict): stages._mark_pushed(db,order)
    order_controls.approve_extra(db,db.get(type(admin),order.client_id),order,charge.id)
    assert order_controls.page_blocker(db,order)
    db.get(Quote,charge.quote_id).payment_status="paid";db.commit()
    assert order_controls.page_blocker(db,order) is None
    assert stages._mark_pushed(db,order)


def test_certificate_independent_current_source_and_expiry(db):
    transcriber, reviewer, signer = make_worker(db),make_worker(db,role=UserRole.ADMIN),make_worker(db)
    order=make_order(db,certification_required=True)
    task=make_assignment(db,transcriber,order,status=AssignmentStatus.SUBMITTED_QA)
    make_segments(db,order,[("Verified words",None)])
    db.add(QaReview(assignment_id=task.id,reviewer_id=reviewer.id,rubric_version="v1",outcome=QaOutcome.PASS,source_hash=current_hash(db,order)))
    cert=make_assignment(db,signer,order,role=AssignmentRole.CERTIFIER,status=AssignmentStatus.IN_PROGRESS)
    credential=CertifierCredential(worker_id=signer.id,kind="texas_csr",number="CSR-test",evidence="Verification evidence",verified=True,verified_by=reviewer.id,expires_on=datetime.now(UTC).date()+timedelta(days=30))
    wording=CertificateWording(kind="texas_csr",wording="Approved testing certificate wording",approved_by=reviewer.id)
    db.add_all([credential,wording]);db.commit()
    signed=certification.sign(db,signer,cert.id,SimpleNamespace(credential_id=credential.id,signature="Test signer"))
    assert certification.valid(db,order).id==signed.id
    assert certification.sign(db,signer,cert.id,SimpleNamespace(credential_id=credential.id,signature="Test signer")).id==signed.id
    db.add(OrderControl(order_id=order.id,confirmed_at=datetime.now(UTC),confirmed_by=reviewer.id))
    db.commit()
    assert certification.valid(db,order) is None
    with pytest.raises(Conflict): stages._mark_pushed(db,order)
    assert db.scalar(select(TranscriptCertificate.id))==signed.id


def test_server_deadline_keeps_saved_answers_and_snapshot(db):
    worker=make_worker(db)
    test=McqAssessmentSet(title="Timed test",category="training",assessment_type="mcq",passing_score_pct=60,is_timed=True,time_limit_minutes=1,is_active=True,allow_retakes=False,max_attempts=1)
    db.add(test);db.flush()
    q=McqQuestion(assessment_set_id=test.id,prompt="Original prompt",options=[{"key":"A","label":"Right"},{"key":"B","label":"Wrong"}],correct_option_key="A",marks=100,sort_order=0)
    db.add(q);db.flush()
    attempt=assessment_attempts.start(db,worker,test,[q]);attempt.answers={str(q.id):"B"};attempt.deadline=datetime.now(UTC)-timedelta(seconds=1)
    q.correct_option_key="B";q.prompt="Changed later";db.commit()
    row, questions, answers, expired=assessment_attempts.prepare(db,worker,test,[q],{str(q.id):"A"})
    assert expired and answers[str(q.id)]=="B"
    assert questions[0].correct_option_key=="A" and questions[0].prompt=="Original prompt"
    assert "correct_option_key" not in str(assessment_attempts.public(row))


def test_generated_preshift_is_private_and_replaces_previous(db):
    admin,worker,other=make_worker(db,role=UserRole.ADMIN),make_worker(db),make_worker(db)
    make_assignment(db,worker,make_order(db))
    first=preshift.generate(db,admin,worker)
    import uuid
    identity=uuid.UUID(first["id"])
    assert preshift.permitted(db,worker,identity)
    assert not preshift.permitted(db,other,identity)
    preshift.generate(db,admin,worker)
    assert not db.get(McqAssessmentSet,identity).is_active


def test_retention_preview_preserves_files_and_legal_hold(db):
    admin=make_worker(db,role=UserRole.ADMIN)
    order=make_order(db,status=OrderStatus.SETTLEMENT_ELIGIBLE)
    version=DeliveryVersion(order_id=order.id,version=1,source_hash="hash",snapshot={"text":"private"},artifacts={},approved_by=admin.id,pdf=b"private-pdf",pushed_at=datetime.now(UTC)-timedelta(days=40))
    db.add_all([version,RetentionRule(data_type="transcript",days=30,created_by=admin.id)])
    db.commit()
    result=retention.purge(db)
    assert result.mode=="preview" and len(result.candidates)==1 and version.pdf==b"private-pdf"
    db.add(LegalHold(order_id=order.id,reason="Preserve for pending dispute",active=True,created_by=admin.id));db.commit()
    assert retention.candidates(db)==[]


def test_finance_role_cannot_open_private_transcript(client,db):
    from app.models import AccessRole, AccessRolePermission
    from app.services import roles
    roles.sync(db)
    role=AccessRole(name="Limited finance");db.add(role);db.flush()
    db.add_all([AccessRolePermission(role_id=role.id,permission_id=p) for p in ("finance.view","orders.view")])
    user=make_worker(db,role=UserRole.ADMIN);user.access_roles=[role];db.commit()
    order=make_order(db)
    response=client.get(f"/api/v1/admin/orders/{order.id}/production-controls",headers=token_for(user))
    assert response.status_code==403
