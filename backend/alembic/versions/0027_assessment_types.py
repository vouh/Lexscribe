"""Written answers and audio transcription/proofreading assessments."""

import sqlalchemy as sa

from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = depends_on = None


def upgrade():
    op.add_column("mcq_assessment_sets", sa.Column("assessment_type", sa.String(16), nullable=False, server_default="mcq"))
    op.add_column("mcq_questions", sa.Column("details", sa.JSON(), nullable=False, server_default="{}"))
    op.alter_column("mcq_results", "score_pct", nullable=True)
    op.alter_column("mcq_results", "passed", nullable=True)
    for name, kind, default, nullable in [
        ("status", sa.String(20), "graded", False), ("assessment_type", sa.String(16), "mcq", False),
        ("passing_score_snapshot", sa.Numeric(5, 2), "70", False),
        ("category_snapshot", sa.String(128), "training", False),
        ("graded_at", sa.DateTime(timezone=True), None, True),
        ("feedback", sa.Text(), None, True),
    ]:
        op.add_column("mcq_results", sa.Column(name, kind, server_default=default, nullable=nullable))
    op.add_column("mcq_results", sa.Column("graded_by", sa.Uuid(), sa.ForeignKey("users.id")))
    op.add_column("mcq_result_answers", sa.Column("answer_text", sa.Text()))
    op.add_column("mcq_result_answers", sa.Column("details_snapshot", sa.JSON()))
    op.add_column("mcq_result_answers", sa.Column("earned_marks", sa.Numeric(5, 2)))
    op.create_table("assessment_audio",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("assessment_set_id", sa.Uuid(), sa.ForeignKey("mcq_assessment_sets.id"), nullable=False),
        sa.Column("filename", sa.String(200), nullable=False), sa.Column("r2_key", sa.String(500), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False), sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("scan_status", sa.String(20), nullable=False), sa.Column("duration_seconds", sa.Numeric(12, 3)),
        sa.Column("checksum", sa.String(64)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_assessment_audio_assessment_set_id", "assessment_audio", ["assessment_set_id"])


def downgrade():
    raise RuntimeError("Restore a reviewed backup rather than discarding saved audio and written assessment answers.")
