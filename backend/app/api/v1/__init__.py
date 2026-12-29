"""Routers grouped by audience. Every non-public router is guarded by security/rbac."""

from fastapi import APIRouter

from . import account, admin, admin_tasks, analytics, client, contact, operations, production, public, worker
from . import support
from . import qa_analysis
from . import assessment_practical
from . import invoices
from . import work
from . import access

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
