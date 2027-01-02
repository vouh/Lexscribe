"""Routers grouped by audience. Every non-public router is guarded by security/rbac."""

from fastapi import APIRouter

from . import (
    access,
    account,
    admin,
    admin_tasks,
    analytics,
    assessment_practical,
    client,
    contact,
    invoices,
    leads,
    operations,
    order_controls,
    production,
    public,
    qa_analysis,
    settlement,
    social,
    support,
    transcript_formats,
    work,
    worker,
)

router = APIRouter(prefix="/api/v1")
router.include_router(public.router)
router.include_router(contact.router)
router.include_router(client.router)
router.include_router(worker.router)
router.include_router(admin.router)
router.include_router(admin_tasks.router)
router.include_router(production.router)
router.include_router(operations.router)
router.include_router(analytics.router)
router.include_router(account.router)
router.include_router(support.router)
router.include_router(qa_analysis.router)
router.include_router(assessment_practical.router)
router.include_router(invoices.router)
router.include_router(work.router)
router.include_router(access.router)
router.include_router(settlement.router)
router.include_router(transcript_formats.router)
router.include_router(leads.router)

router.include_router(social.router)

router.include_router(order_controls.router)

from . import certification

router.include_router(certification.router)

from . import training

router.include_router(training.router)

from . import issues

router.include_router(issues.router)

from . import launch

router.include_router(launch.router)

from . import dashboard_feed

router.include_router(dashboard_feed.router)
