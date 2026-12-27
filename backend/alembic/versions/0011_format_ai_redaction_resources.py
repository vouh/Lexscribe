"""Format/AI limits, redaction workflow, template resources.

Revision ID: 0011
Revises: 0010
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("max_ai_runs", sa.Integer(), nullable=False, server_default="3"))
    op.add_column("orders", sa.Column("ai_runs_used", sa.Integer(), nullable=False, server_default="0"))
    op.create_table(
        "redaction_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("requested_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reviewed_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("redacted_text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_redaction_requests_order_id", "redaction_requests", ["order_id"])
    op.execute(
        """
        INSERT INTO resource_notes (id, title, body, category, link_url, sort_order, is_published, created_at)
        VALUES
        (
          gen_random_uuid(),
          'Texas Uniform Format Manual (official PDF)',
          'Free official Texas Judicial Branch Uniform Format Manual. Use this as the authoritative source for 25-line pages, Q./A. tabs, format box, and verbatim court style. LexScribe encodes these rules in the task format profile and submit linter.',
          'templates',
          'https://www.txcourts.gov/media/190785/Uniform-Format-Manual-07012010.pdf',
          10,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Texas UFM web resources',
          'Court Reporters Certification portal with the Uniform Format Manual landing page and related statutes/rules. Bookmark this when you need the latest official links.',
          'templates',
          'https://www.txcourts.gov/jbcc/court-reporters-certification/statutes-rules-and-resources-for-court-reporters-firms/uniform-format-manual/',
          11,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Federal transcript style (LexScribe v0)',
          'Federal jobs use LexScribe Federal v0 until a firm sample DOCX is supplied: 8.5×11, line-numbered pages, true verbatim, Q./A. where examination style applies. Ask ops for a redacted sample to replace this placeholder.',
          'templates',
          NULL,
          12,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Plain verbatim guidance',
          'Business/plain verbatim jobs follow the order true vs clean setting. True keeps um/uh/false starts; clean removes fillers but keeps meaning. Speaker labels open each turn. Tag sensitive data in place.',
          'templates',
          NULL,
          13,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'True vs clean verbatim',
          'TRUE verbatim: preserve speech as spoken (ums, false starts). CLEAN verbatim: remove fillers; keep substance. Court-style Texas UFM / Federal jobs stay true unless a contract says otherwise. The order card shows which mode applies.',
          'guides',
          NULL,
          14,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Sensitive tags and redaction',
          'Tag with {{SENS:SSN}} (or DL, DOB, ADDRESS, FINANCIAL, etc.) around sensitive words — never delete them. Proofreader/admin reviews the index, approves, then a derived redacted copy is generated. The unredacted original stays in the system.',
          'policy',
          NULL,
          15,
          true,
          now()
        );
        """
    )


def downgrade() -> None:
    op.execute("DELETE FROM resource_notes WHERE category = 'templates' OR title IN ('True vs clean verbatim', 'Sensitive tags and redaction')")
    op.drop_index("ix_redaction_requests_order_id", table_name="redaction_requests")
    op.drop_table("redaction_requests")
    op.drop_column("orders", "ai_runs_used")
    op.drop_column("orders", "max_ai_runs")
