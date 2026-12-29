"""Audit entries in plain words for the Audit Logs page. The stored codes and the CSV export stay as they are."""

import re
import uuid
from collections import defaultdict

from sqlalchemy import select

from app.models import (
    AccessRole,
    AssessmentAudio,
    Assignment,
    AuditLog,
    ContactMessage,
    MediaFile,
    Order,
    PayrollRecord,
    Permission,
    ResourceNote,
    Speaker,
    SupportThread,
    TranscriptSegment,
    User,
    Wallet,
)
from app.models.assessments import McqResult
from app.models.production import DeliveryVersion, Quote, RevisionRequest

ACTIONS = {
    "settlement.reopened": "Reopened an unpaid settlement with a recorded reason",
    'lead.created': 'Created a lead',
    'lead.updated': 'Updated a lead',
    'lead.merged': 'Merged duplicate leads',
    'content.created': 'Created a content draft',
    'content.changed': 'Changed a content draft',
    'content.lead_review': 'Submitted content for lead review',
    'content.final_approval': 'Reviewed content for final approval',
    'content.approved': 'Approved content for publication',
    'content.scheduled': 'Scheduled approved content',
    'content.published': 'Recorded published content',
    'rota.created': 'Planned a shift',
    'rota.updated': 'Changed a shift',
    'rota.deleted': 'Removed a shift',
    'research.created': 'Added research findings',
    'order.details_confirmed': 'Confirmed production details',
    'order.page_cap_set': 'Set a transcript page cap',
    'order.pages_recorded': 'Recorded final transcript pages',
    'order.extra_pages_approved': 'Approved additional transcript pages',
    'processing_terms.approved': 'Approved a processing-terms version',
    'certification.task_created': 'Created an independent certification task',
    'certification.signed': 'Signed a transcript certificate',
    'credential.verified': 'Verified a certifier credential',
    'credential.revoked': 'Revoked a certifier credential',
    'certificate_wording.approved': 'Approved certificate wording',
    'qualification.approved': 'Approved an expert qualification milestone',
    'qualification.supervised_assigned': 'Assigned a supervised qualification task',
    'resource.acknowledged': 'Acknowledged a training resource',
    'training.module_completed': 'Recorded training-module completion',
    'issue.opened': 'Opened an operational issue',
    'issue.updated': 'Recorded an issue decision',
    'handover.created': 'Sent a shift handover',
    'handover.acknowledged': 'Acknowledged a shift handover',
    'routing.warning_overridden': 'Assigned an expert with a recorded warning reason',
    'ai.off_attempt': 'Blocked assistance while disabled',
    'assessment.manual_assistance_denied': 'Blocked assistance in a manual practical',
    'assessment.assistance_used': 'Used assistance in a practical',
    'retention.rule_created': 'Created a retention rule',
    'retention.rule_removed': 'Removed a retention rule',
    'retention.hold_created': 'Placed a legal hold',
    'retention.hold_released': 'Released a legal hold',
    'retention.deletion_changed': 'Changed automatic retention deletion',
    'retention.removed': 'Removed expired case content',
    'delivery.accepted': 'Accepted a delivered transcript',
    'delivery.disputed': 'Disputed a delivered transcript',

    "settlement.created": "Created a monthly settlement",
    "settlement.closed": "Closed a monthly settlement",
    "settlement.rates_set": "Set settlement exchange rates and fees",
    "settlement.approved": "Approved a monthly settlement",
    "settlement.paid": "Recorded monthly settlement payouts",
    "account.updated": "Updated their own profile",
    "ai.draft_created": "AI draft created",
    "ai.draft_overwrite_confirmed": "Replaced a transcript with a new AI draft",
    "ai.global_access_updated": "Turned AI on or off for the whole site",
    "assessment.audio_authorized": "Started uploading assessment audio",
    "assessment.audio_checked": "Assessment audio security check finished",
    "assessment.generated_from_rules": "Created an assessment from the rules",
    "assessment.graded": "Graded an assessment",
    "assessment.submitted_for_marking": "Handed in an assessment",
    "assignment.accepted": "Accepted a task",
    "assignment.declined": "Declined a task",
    "audit.exported": "Exported the audit log",
    "commercial.client_audio_minute_rate_updated": "Changed the client price per audio minute",
    "commercial.quote_rules_updated": "Changed the pricing rules",
    "contact.deleted": "Deleted an enquiry",
    "delivery.downloaded": "Downloaded a finished transcript",
    "delivery.download_changed": "Changed whether the client can download",
    "delivery.emailed": "Emailed a finished transcript to the client",
    "delivery.file_attached": "Added a file to a finished transcript",
    "delivery.file_removed": "Removed a file from a finished transcript",
    "delivery.formatted": "Applied a transcript template",
    "delivery.frozen": "Finished transcript saved",
    "delivery.pushed": "Sent a finished transcript to the client",
    "delivery.viewed": "Opened a finished transcript",
    "document.removed": "Removed a work document",
    "document.submitted": "Submitted a work document",
    "document.uploaded": "Uploaded a work document",
    "glossary.term_added": "Added a glossary term",
    "glossary.term_deleted": "Deleted a glossary term",
    "invoice.created": "Created an invoice",
    "invoice.email_queued": "Emailed an invoice",
    "invoice.template_default": "Changed the invoice template used first",
    "invoice.template_deleted": "Deleted an invoice template",
    "invoice.template_saved": "Saved an invoice template",
    "media.scan_completed": "File security check finished",
    "media.upload_authorized": "Started uploading a file",
    "media.upload_discarded": "Removed an uploaded file",
    "media.viewed": "Opened an uploaded file",
    "notification.recipients_updated": "Changed the notification email addresses",
    "notification.template_updated": "Changed a notification message",
    "notifications.deleted": "Deleted their notifications",
    "order.admin_task_created": "Started adding a task",
    "order.admin_task_discarded": "Discarded an unfinished task",
    "order.intake_approved": "Approved an order",
    "order.intake_created": "Placed an order",
    "order.protected_identities_viewed": "Viewed protected names",
    "order.settlement_eligible": "Order ready for final settlement",
    "order.stage_updated": "Changed an order's stage",
    "order.task_details_updated": "Changed an order's task details",
    "payment.balance_captured": "Remaining balance collected",
    "payment.confirmed": "Payment received",
    "payment.failed": "Payment failed",
    "payment.problem": "Payment needs attention",
    "payment.refunded": "Payment refunded",
    "payroll.exported": "Exported payroll",
    "payroll.retention_released": "Released held-back pay",
    "payroll.wallet_credited": "Added pay to an expert's wallet",
    "proofreading.approved_for_delivery": "Approved a transcript for delivery",
    "proofreading.returned_for_rework": "Sent a transcript back for more work",
    "qa.reviewed": "Reviewed a transcript",
    "quote.accepted": "Accepted a quotation",
    "checkout.started": "Opened payment",
    "quote.issued": "Set the client's price",
    "redaction.generated": "Created a redacted copy",
    "redaction.rejected": "Rejected a redaction",
    "redaction.requested": "Asked for a redacted copy",
    "reference.links_issued": "Opened reference documents",
    "resource.created": "Added a resource",
    "resource.deleted": "Deleted a resource",
    "resource.downloaded": "Downloaded a resource",
    "resource.updated": "Changed a resource",
    "resource.upload_authorized": "Started uploading a resource file",
    "resource.upload_verified": "Resource file security check finished",
    "revision.decided": "Answered a correction request",
    "revision.requested": "Asked for a correction",
    "role.created": "Created a role",
    "role.deleted": "Deleted a role",
    "role.updated": "Changed a role",
    "speaker.deleted": "Deleted a speaker",
    "speaker.renamed": "Renamed a speaker",
    "support.conversation_cleared_for_me": "Cleared a support chat from their view",
    "support.message_sent": "Sent a support message",
    "support.messages_deleted_for_me": "Deleted support messages from their view",
    "task.assigned": "Assigned a task",
    "task.claim_approved": "Approved a task claim",
    "task.claim_rejected": "Rejected a task claim",
    "task.claim_requested": "Asked to take a task",
    "task.deleted": "Deleted a task",
    "task.opened": "Opened a task to all eligible experts",
    "task.published": "Published a task",
    "task.reopened": "Reopened a task",
    "task.republished": "Published a task again",
    "task.returned": "Returned a task to the expert",
    "task.status_changed": "Changed a task's status",
    "task.unpublished": "Unpublished a task",
    "task.updated": "Changed a task",
    "task.withdrawn": "Took a task back from an expert",
    "transcript.boundary_closed": "Closed a gap in a transcript",
    "transcript.exported": "Exported a transcript",
    "transcript.opened": "Opened a transcript",
    "transcript.segment_created": "Added a line to a transcript",
    "transcript.segment_deleted": "Deleted a line from a transcript",
    "transcript.segment_split": "Split a line in a transcript",
    "transcript.segment_updated": "Edited a line in a transcript",
    "transcript.submitted": "Submitted a transcript",
    "user.access_changed": "Changed account role and permissions",
    "user.approved": "Approved an account",
    "user.created": "Created an account",
    "user.deleted": "Deleted an account",
    "user.invite_resent": "Sent a new setup link",
    "user.rejected": "Rejected an account",
    "user.updated": "Changed an account",
    "wallet.adjustment": "Adjusted an expert's wallet",
    "wallet.payout": "Paid an expert",
    "wallet.payroll_credit": "Added pay to an expert's wallet",
    "worker.quality_assigned": "Changed an expert's skill level",
    "worker.nda_accepted": "Accepted the confidentiality agreement",
    "worker.qualification_reviewed": "Checked an expert's qualifications",
    "worker.rated": "Rated an expert",
    "worker.rating_removed": "Removed an expert's rating",
    "worker_profile.updated": "Updated their expert profile",
    "working_month.changed": "Changed the dates of a working month",
    "working_month.created": "Added a working month",
    "working_month.deleted": "Deleted a working month",
}

_LABELS = {
    "count": "How many", "rows": "Rows exported", "q": "Search used", "clean": "Passed the security check",
    "duration_seconds": "Length", "notice": "Message to the expert", "send_invite": "Setup link emailed",
    "ai_authorized": "AI allowed", "external_ai_authorized": "Outside AI allowed", "ai_enabled": "AI", "enabled": "Turned on",
    "due_at": "New deadline", "redacted": "Redacted copy", "full": "Full refund", "company_owned": "Owned by LexScribe",
    "bespoke": "Needs a custom quote", "quote_review_required": "Price needs review", "sensitive_tags": "Sensitive items marked",
    "coverage_gaps_confirmed": "Gaps confirmed", "from_support": "Sent by support", "restored_default": "Back to the standard text",
    "kind": "Message", "previous": "Before", "new": "After", "before": "Before", "after": "After", "worker_id": "Expert",
    "client_id": "Client", "model": "AI model", "segments": "Lines", "chars": "Characters", "at_ms": "At", "start_ms": "Starts at",
    "end_ms": "Ends at", "previous_end_ms": "Ended at", "critical_errors": "Critical errors", "rate_per_audio_minute": "Price per audio minute",
    "email": "Email", "fields": "Changed", "previous_kind": "File type", "member_ids": "Staff", "members": "Staff",
}  # fmt: skip
# For the computer only, or already said by the entry itself.
_HIDDEN = {"ids", "source", "intake_version", "rules_hash", "index_empty", "storage_retained", "context", "template", "account_name"}
_PEOPLE = {"worker_id", "client_id", "member_ids", "members"}
# Only worth a line when true.
_ONLY_TRUE = {"redacted", "bespoke", "company_owned", "quote_review_required", "restored_default", "from_support"}
# Text people typed is shown exactly as written.
_TYPED = {"title", "term", "note", "notes", "reason", "comment", "email", "filename", "display_name", "label", "previous_text", "name", "username", "q", "notice"}
_PAYMENT_PART = {"deposit": "First half", "balance": "Second half", "full": "Full amount"}
_CODE = re.compile(r"[a-z][a-z0-9]*(_[a-z0-9]+)*")


def _words(value: str) -> str:
    text = value.replace("_", " ").replace(".", " ").strip()
    text = re.sub(r"\bworker(s?)\b", r"expert\1", text)  # Shown to people as experts.
    return text[:1].upper() + text[1:]


def label(action: str) -> str:
    return ACTIONS.get(action) or _words(action)


def matching(text: str) -> list[str]:
    """Actions whose plain name contains what was typed."""
    return [action for action, name in ACTIONS.items() if text.strip().lower() in name.lower()]


def _uuid(value) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


def _clock(seconds: float) -> str:
    whole = round(seconds)
    hours, minutes, rest = whole // 3600, whole % 3600 // 60, whole % 60
    return " ".join(f"{n} {unit}" for n, unit in ((hours, "h"), (minutes, "min"), (rest, "s")) if n) or "0 s"


def _value(key: str, value, names: dict, permissions: dict) -> str:
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, dict):
        if set(value) == {"from", "to"}:
            return f"{_value(key, value['from'], names, permissions)} → {_value(key, value['to'], names, permissions)}"
        return "; ".join(f"{item['label']}: {item['value']}" for item in _lines(value, names, permissions))
    if isinstance(value, list | tuple | set):
        # Permission names have commas of their own, so each gets a line.
        return ("\n" if key == "permissions" else ", ").join(_value(key, item, names, permissions) for item in value)
    if value is None or value == "":
        return "none"
    if key in _PEOPLE:
        return names.get(str(value), "An account that was removed" if _uuid(value) else str(value))
    if key == "permissions":
        return permissions.get(value, str(value))
    if key.endswith("_ms") and isinstance(value, int | float):
        return _clock(value / 1000)
    if key == "duration_seconds" and isinstance(value, int | float):
        return _clock(value)
    if key == "format":
        return {"docx": "Word", "pdf": "PDF"}.get(value, str(value))
    text = str(value)
    if key not in _TYPED:
        text = " → ".join(_words(part) if _CODE.fullmatch(part) else part for part in text.split(" -> "))
    return text


def _lines(meta: dict, names: dict, permissions: dict) -> list[dict]:
    lines = []
    if {"from", "to"} <= set(meta):
        lines.append({"label": "Changed", "value": _value("", {"from": meta["from"], "to": meta["to"]}, names, permissions)})
        meta = {k: v for k, v in meta.items() if k not in {"from", "to"}}
    for key, value in meta.items():
        technical = key in _HIDDEN or "checksum" in key or (key.endswith("_id") and key not in _PEOPLE)
        if technical or value is None or value == "" or value == [] or value == {} or (key in _ONLY_TRUE and value is False):
            continue
        text = _value(key, value, names, permissions)
        if text:
            lines.append({"label": _LABELS.get(key) or _words(key), "value": text})
    return lines


def _details(row: AuditLog, names: dict, permissions: dict) -> list[dict]:
    meta = dict(row.meta or {})
    if row.action == "payment.confirmed" and meta.get("stage") in _PAYMENT_PART:
        meta = {"payment": _PAYMENT_PART[meta.pop("stage")], **meta}
    return _lines(meta, names, permissions)


def _load(db, model, ids: set) -> dict:
    keys = [key for key in map(_uuid, ids) if key]
    return {str(row.id): row for row in db.scalars(select(model).where(model.id.in_(keys)))} if keys else {}


# What each record leads to: an order or a person, and the word for it.
_ON_ORDER = {
    "assignment": (Assignment, "Task"), "delivery_version": (DeliveryVersion, "Finished transcript"), "media_file": (MediaFile, "File for"),
    "quote": (Quote, "Invoice for"), "revision_request": (RevisionRequest, "Correction for"), "speaker": (Speaker, "Transcript"),
    "transcript_segment": (TranscriptSegment, "Transcript"),
}  # fmt: skip
_ON_PERSON = {
    "wallet": (Wallet, "worker_id", "Expert"), "payroll_record": (PayrollRecord, "worker_id", "Expert"),
    "support_thread": (SupportThread, "user_id", "Chat with"), "assessment_result": (McqResult, "worker_id", "Expert"),
}  # fmt: skip
_NAMED = {
    "resource_note": (ResourceNote, "title", "Resource"), "access_role": (AccessRole, "name", "Role"),
    "contact_message": (ContactMessage, "name", "Enquiry from"), "assessment_audio": (AssessmentAudio, "filename", "File"),
}  # fmt: skip


def explain(db, rows: list[AuditLog]) -> list[dict]:
    """For each row: the plain action, what it was about (None when that is gone or obvious) and its details."""
    ids = defaultdict(set)
    people = set()
    for row in rows:
        ids[row.entity_type].add(row.entity_id)
        for key in _PEOPLE & set(row.meta or {}):
            value = row.meta[key]
            people |= {str(item) for item in (value if isinstance(value, list) else [value])}
    found = {kind: _load(db, spec[0], ids[kind]) for kind, spec in {**_ON_ORDER, **_ON_PERSON, **_NAMED}.items()}
    orders = _load(db, Order, ids["order"] | {str(r.order_id) for kind in _ON_ORDER for r in found[kind].values()})
    people |= ids["user"] | ids["worker_profile"]
    people |= {str(getattr(r, spec[1])) for kind, spec in _ON_PERSON.items() for r in found[kind].values()}
    names = {key: user.full_name for key, user in _load(db, User, people).items()}
    permissions = {p.id: f"{p.category}: {p.label}" for p in db.scalars(select(Permission))}

    def about(row: AuditLog) -> dict | None:
        kind, key = row.entity_type, row.entity_id
        meta = row.meta or {}
        if kind == "order" or kind in _ON_ORDER:
            record = found[kind].get(key) if kind != "order" else None
            order = orders.get(key if kind == "order" else str(record.order_id) if record else "")
            word = "Order" if kind == "order" else _ON_ORDER[kind][1]
            value = f"{order.matter_name or 'Untitled'} ({order.reference})" if order else meta.get("task_name") or meta.get("reference")
        elif kind in {"user", "worker_profile"}:
            word, value = "Account", meta.get("account_name") or meta.get("name") or names.get(key) or meta.get("username") or meta.get("email")
        elif kind in _ON_PERSON:
            record, word = found[kind].get(key), _ON_PERSON[kind][2]
            value = names.get(str(getattr(record, _ON_PERSON[kind][1]))) if record else None
        elif kind in _NAMED:
            record, word = found[kind].get(key), _NAMED[kind][2]
            value = getattr(record, _NAMED[kind][1]) if record else meta.get(_NAMED[kind][1])
        else:
            return None
        return {"label": word, "value": value} if value else None

    def action_label(row: AuditLog) -> str:
        meta = row.meta or {}
        subject = about(row)
        if row.action != "user.access_changed":
            if row.entity_type in {"user", "worker_profile"}:
                name = f"@{meta['username']}" if meta.get("username") else subject["value"] if subject else None
                if name:
                    account_actions = {
                        "user.deleted": f"Deleted {name}'s account",
                        "user.created": f"Created {name}'s account",
                        "user.approved": f"Approved {name}'s account",
                        "user.rejected": f"Rejected {name}'s account",
                        "user.updated": f"Changed {name}'s account",
                        "user.invite_resent": f"Sent a new setup link to {name}",
                        "worker.qualification_reviewed": f"Checked {name}'s qualifications",
                        "worker.rated": f"Rated {name}",
                        "worker.quality_assigned": f"Changed {name}'s skill level",
                    }
                    if row.action in account_actions:
                        return account_actions[row.action]
            result = label(row.action)
            if subject:
                result += f" — {subject['value']}"
            worker = names.get(str(meta.get("worker_id", "")))
            if worker and row.action in {"task.assigned", "task.claim_approved", "task.claim_rejected", "task.withdrawn", "task.returned"}:
                result += f" · {worker}"
            return result
        name = meta.get("account_name") or names.get(row.entity_id)
        if not name:
            return "Changed access for a removed account"
        if meta.get("role"):
            return f"Changed {name}'s role to {meta['role']}"
        if meta.get("added"):
            return f"Assigned {meta['added']} to {name}"
        if meta.get("removed"):
            return f"Removed {meta['removed']} from {name}"
        return f"Changed {name}'s role and permissions"

    return [{"label": action_label(row), "about": about(row), "lines": _details(row, names, permissions)} for row in rows]
