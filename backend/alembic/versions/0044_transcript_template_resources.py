"""List the transcript template examples as ordinary resources, so admins can edit, add and delete them."""

import uuid

import sqlalchemy as sa

from alembic import op

revision = "0044_templates"
down_revision = "0043"
branch_labels = depends_on = None

NAMESPACE = uuid.UUID("61c1b41b-5cf8-49ee-836a-c2bbd8364f59")
COURT, DEPOSITION = "UFM court proceeding\nHearings, trials and motions", "Deposition\nSworn testimony before trial"
PLAIN, ADDONS = "Plain verbatim\nInterviews, meetings and business recordings", "Add-ons\nSettings that can apply to any court version"
ROWS = [
    ("V1", "V1 · Stenographic, certified", COURT), ("V2", "V2 · From a recording, certified", COURT), ("V3", "V3 · Uncertified", COURT),
    ("V4", "V4 · Stenographic, certified", DEPOSITION), ("V5", "V5 · From a recording, certified", DEPOSITION), ("V6", "V6 · Uncertified", DEPOSITION),
    ("V7", "V7 · Sworn statement", "EUO / sworn statement\nExaminations under oath"),
    ("V8", "V8 · Federal transcript", "Federal\nFederal court matters"),
    ("V9", "V9 · True verbatim", PLAIN), ("V10", "V10 · Clean verbatim", PLAIN),
    ("initials", "Initials for protected names", ADDONS), ("timestamps", "Timestamps", ADDONS),
    ("redacted", "Redacted copy", ADDONS), ("glossary", "Glossary and term list", ADDONS),
]  # fmt: skip
notes = sa.table(
    "resource_notes", sa.column("id", sa.Uuid()), sa.column("title", sa.String()), sa.column("body", sa.Text()),
    sa.column("category", sa.String()), sa.column("sort_order", sa.Integer()), sa.column("is_published", sa.Boolean()),
    sa.column("audience", sa.String()), sa.column("attachment_key", sa.String()), sa.column("attachment_name", sa.String()),
    sa.column("attachment_mime", sa.String()), sa.column("attachment_status", sa.String()),
)  # fmt: skip


def _id(key):
    return uuid.uuid5(NAMESPACE, f"transcript-template-{key}")


def upgrade():
    op.bulk_insert(notes, [
        {"id": _id(key), "title": title, "body": body, "category": "transcript templates", "sort_order": n, "is_published": True,
         "audience": "worker", "attachment_key": f"builtin/{key}", "attachment_name": f"{title.replace(' · ', ' ')}.pdf",
         "attachment_mime": "application/pdf", "attachment_status": "clean"}
        for n, (key, title, body) in enumerate(ROWS, 1)
    ])  # fmt: skip


def downgrade():
    op.execute(notes.delete().where(notes.c.id.in_([_id(key) for key, _, _ in ROWS])))
