"""Star ratings that admins give workers, separate from assessments and transcript QA."""

import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "worker_ratings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("worker_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("rated_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("stars BETWEEN 1 AND 5", name="ck_worker_rating_stars"),
    )
    op.create_index("ix_worker_ratings_worker_id", "worker_ratings", ["worker_id"])


def downgrade():
    op.drop_table("worker_ratings")
