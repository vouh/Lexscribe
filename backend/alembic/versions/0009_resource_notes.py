"""worker resources notes library

Revision ID: 0009
Revises: 0008
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "resource_notes",
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("link_url", sa.String(length=500), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_resource_notes_category", "resource_notes", ["category"])

    # Seed the former Help & Support notes so workers still see them under Resources.
    op.execute(
        """
        INSERT INTO resource_notes (id, title, body, category, link_url, sort_order, is_published, created_at)
        VALUES
        (
          gen_random_uuid(),
          'Player shortcuts',
          'Play/pause, rewind and speed controls for the synchronized media player in the transcript editor.',
          'guides',
          '/worker/workspace',
          10,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Matter glossary',
          'Use confirmed spellings of names, places and exhibits for each assigned order.',
          'guides',
          '/worker/glossary',
          20,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Transcript editor',
          'Verify the AI draft, tag sensitive data, and submit for independent QA.',
          'guides',
          '/worker/workspace',
          30,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'QA feedback',
          'Review scores and error categories so you can correct patterns before the next job.',
          'guides',
          '/worker/qa-feedback',
          40,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Escalation path',
          'If audio quality, clearance, or a critical redaction issue blocks delivery, escalate: (1) assigned reviewer / proofreader, (2) QA lead, (3) operations manager. Do not email original recordings or unredacted transcript content — use the portal so access stays assignment-scoped and audited.',
          'escalation',
          NULL,
          50,
          true,
          now()
        ),
        (
          gen_random_uuid(),
          'Formatting & confidentiality',
          'Texas UFM, Federal and Plain Verbatim rules are enforced by the rule engine and 25-line linter. Follow true/clean verbatim mode guidance in the editor. Tag sensitive data in place — never delete it silently. Certified (CSR) jobs are only offered when your profile shows verified CSR eligibility.',
          'policy',
          '/worker/profile',
          60,
          true,
          now()
        );
        """
    )


def downgrade() -> None:
    op.drop_index("ix_resource_notes_category", table_name="resource_notes")
    op.drop_table("resource_notes")
