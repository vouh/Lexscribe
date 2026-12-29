"""A second permission boundary for staff access to private case content."""
from fastapi import Request

from app.core.errors import Forbidden
from app.models.enums import ADMIN_ROLES
from app.security.auth import authenticate
from app.security.rbac import LiveDbSession, signed_in_user
from app.services import access


def protected(path):
    parts=path.strip('/').split('/')
    if not path.startswith('/api/v1/'):return False
    # Resources and assessment media are training content, not client case files.
    if any(x in parts for x in ('resources','social-resources','assessments','assessment-audio','certification','invoices')):return False
    if path.startswith(('/api/v1/admin/task-drafts/', '/api/v1/admin/tasks/', '/api/v1/work/', '/api/v1/admin/redactions', '/api/v1/admin/qa-tasks/')):
        return True
    if path.startswith('/api/v1/client/orders/') and not any(x in parts for x in ('invoice','checkout','confirm-payment','accept-quotation','page-charges','delivery-response')):
        return True
    if path.startswith(('/api/v1/worker/assignments/', '/api/v1/worker/tasks/')):return True
    return bool(set(parts)&{'uploads','deliveries','attachments','transcript','segments','speakers','glossary','preview','export','protected-identities','production-controls','format','formats','work-files'})

def guard(request:Request,db:LiveDbSession):
    if not protected(request.url.path):return
    user=signed_in_user(authenticate(request),db)
    require(db,user)

def require(db,user):
    if user.role in ADMIN_ROLES and not access.can(db,user,'orders.files'):
        from app.services.operational_alerts import access_refusal
        access_refusal(db,user)
        raise Forbidden('Your role does not include private case-file access',code='CASE_FILES_DENIED')

def strip(data):
    # Financial staff may see the business record while the case payload stays private.
    for key in ('media','deliveries','glossary','transcript','speakers','protected_identities','files'):
        if key in data:data[key]=[] if isinstance(data[key],list) else None
    data['intake']=None
    return data
