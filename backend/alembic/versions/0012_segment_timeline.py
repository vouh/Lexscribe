"""Typed timeline segments and retained provider output.

Revision ID: 0012
Revises: 0011
"""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("transcript_segments", sa.Column("segment_type", sa.String(20), nullable=False, server_default="dialogue"))
    op.add_column("transcript_segments", sa.Column("action_category", sa.String(60), nullable=True))
    op.add_column("transcript_segments", sa.Column("dialogue_role", sa.String(20), nullable=True))
    op.add_column("transcript_segments", sa.Column("source", sa.String(20), nullable=False, server_default="legacy"))
    op.add_column("transcript_segments", sa.Column("critical", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("transcript_segments", sa.Column("timing_estimated", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("transcription_jobs", sa.Column("source_result", sa.JSON(), nullable=True))
    op.add_column("transcription_jobs", sa.Column("replaced_snapshot", sa.JSON(), nullable=True))
    op.add_column("redaction_requests", sa.Column("source_hash", sa.String(64), nullable=True))
    op.add_column("orders", sa.Column("proceeding_type", sa.String(40), nullable=True))
    op.add_column("orders", sa.Column("template_version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("orders", sa.Column("timestamp_mode", sa.String(20), nullable=True))
    op.add_column("orders", sa.Column("timestamp_interval_seconds", sa.Integer(), nullable=False, server_default="60"))
    op.add_column("orders", sa.Column("protected_identities", sa.JSON(), nullable=True))
    op.add_column("orders", sa.Column("protect_identities", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("orders", sa.Column("template_options", sa.JSON(), nullable=True))
    op.add_column("orders", sa.Column("redaction_categories", sa.JSON(), nullable=True))
    op.add_column("orders", sa.Column("redaction_policy_approved", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("transcript_segments", "timing_estimated")
    op.drop_column("transcript_segments", "critical")
    op.drop_column("redaction_requests", "source_hash")
    for column in ("redaction_policy_approved", "redaction_categories", "template_options", "protect_identities",
                   "protected_identities", "timestamp_interval_seconds", "timestamp_mode", "template_version", "proceeding_type"):
        op.drop_column("orders", column)
    op.drop_column("transcription_jobs", "source_result")
    op.drop_column("transcription_jobs", "replaced_snapshot")
    op.drop_column("transcript_segments", "source")
    op.drop_column("transcript_segments", "action_category")
    op.drop_column("transcript_segments", "dialogue_role")
    op.drop_column("transcript_segments", "segment_type")
