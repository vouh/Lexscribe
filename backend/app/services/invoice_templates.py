"""Ready-made and saved invoice designs, and the one new invoices start from."""

import base64
import json
import uuid
from functools import lru_cache

from sqlalchemy import func, select

from app import audit
from app.core.errors import Conflict, NotFound
from app.documents import invoice_design
from app.models import OperationalSetting
from app.models.production import InvoiceTemplate

DEFAULT_KEY = "invoice_default_template"
_STARTERS = {s["ref"]: s for s in invoice_design.STARTERS}
MAX_SAVED = 60


@lru_cache(maxsize=128)
def _thumbnail(design: str) -> str:
    return image(invoice_design.pictures(json.loads(design), invoice_design.SAMPLE, dpi=48)[0])


def image(png: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(png).decode()


def _out(ref, name, design, builtin):
    design = invoice_design.clean(design)
    return {"ref": ref, "name": name, "design": design, "builtin": builtin,
            "thumbnail": _thumbnail(json.dumps(design, sort_keys=True))}  # fmt: skip


def _saved(db, ref) -> InvoiceTemplate | None:
    try:
        return db.get(InvoiceTemplate, uuid.UUID(str(ref)))
    except ValueError:
        return None


def default_ref(db) -> str:
    setting = db.get(OperationalSetting, DEFAULT_KEY)
    ref = setting.value if setting else None
    return ref if ref in _STARTERS or (ref and _saved(db, ref)) else invoice_design.STARTERS[0]["ref"]


def default_design(db) -> dict:
    ref = default_ref(db)
    return invoice_design.clean(_STARTERS[ref]["design"] if ref in _STARTERS else _saved(db, ref).design)


def listed(db) -> dict:
    saved = db.scalars(select(InvoiceTemplate).order_by(InvoiceTemplate.created_at.desc(), InvoiceTemplate.id))
    return {
        "templates": [_out(s["ref"], s["name"], s["design"], True) for s in invoice_design.STARTERS]
        + [_out(str(t.id), t.name, t.design, False) for t in saved],
        "default_ref": default_ref(db),
    }


def _name_free(db, name, but=None):
    query = select(InvoiceTemplate.id).where(func.lower(InvoiceTemplate.name) == name.lower())
    if db.scalar(query.where(InvoiceTemplate.id != but) if but else query) or name.lower() in {
        s["name"].lower() for s in invoice_design.STARTERS
    }:
        raise Conflict("A template with this name already exists", code="NAME_TAKEN")


def _record(db, admin, action, name):
    audit.record(db, actor_id=admin.id, action=action, entity_type="invoice_template", entity_id=name, meta={"name": name})


def create(db, admin, name, design) -> dict:
    _name_free(db, name)
    if (db.scalar(select(func.count()).select_from(InvoiceTemplate)) or 0) >= MAX_SAVED:
        raise Conflict(f"You can save {MAX_SAVED} templates. Delete one first.")
    row = InvoiceTemplate(name=name, design=invoice_design.clean(design), created_by=admin.id)
    db.add(row)
    db.flush()
    _record(db, admin, "invoice.template_saved", name)
    db.commit()
    return _out(str(row.id), row.name, row.design, False)


def update(db, admin, template_id, name, design) -> dict:
    row = db.get(InvoiceTemplate, template_id)
    if row is None:
        raise NotFound("Template not found")
    _name_free(db, name, but=row.id)
    row.name, row.design = name, invoice_design.clean(design)
    _record(db, admin, "invoice.template_saved", name)
    db.commit()
    return _out(str(row.id), row.name, row.design, False)


def remove(db, admin, template_id) -> None:
    """Invoices keep their own copy of a design, so deleting a template never changes one."""
    row = db.get(InvoiceTemplate, template_id)
    if row is None:
        raise NotFound("Template not found")
    _record(db, admin, "invoice.template_deleted", row.name)
    db.delete(row)
    db.commit()


def make_default(db, admin, ref) -> None:
    row = None if ref in _STARTERS else _saved(db, ref)
    if ref not in _STARTERS and row is None:
        raise NotFound("Template not found")
    setting = db.get(OperationalSetting, DEFAULT_KEY)
    if setting is None:
        db.add(OperationalSetting(key=DEFAULT_KEY, value=ref, updated_by=admin.id))
    else:
        setting.value, setting.updated_by = ref, admin.id
    _record(db, admin, "invoice.template_default", row.name if row else _STARTERS[ref]["name"])
    db.commit()
