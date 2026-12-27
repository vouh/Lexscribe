"""Several workers can claim one open task; the admin accepts one of them."""

import sqlalchemy as sa

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "task_claims",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("assignment_id", sa.Uuid(), sa.ForeignKey("assignments.id"), nullable=False),
        sa.Column("worker_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("assignment_id", "worker_id", name="uq_task_claim_worker"),
    )
    op.create_index("ix_task_claims_assignment_id", "task_claims", ["assignment_id"])
    op.create_index("ix_task_claims_worker_id", "task_claims", ["worker_id"])
    # A pending claim used to hold the task itself.
    op.execute(
        "INSERT INTO task_claims (id, assignment_id, worker_id, status, claimed_at) "
        "SELECT gen_random_uuid(), id, worker_id, 'pending', now() FROM assignments "
        "WHERE status = 'waiting_approval' AND worker_id IS NOT NULL"
    )
    op.execute("UPDATE assignments SET worker_id = NULL WHERE status = 'waiting_approval'")


def downgrade():
    op.execute(
        "UPDATE assignments a SET worker_id = (SELECT c.worker_id FROM task_claims c WHERE c.assignment_id = a.id "
        "AND c.status = 'pending' ORDER BY c.claimed_at LIMIT 1) WHERE a.status = 'waiting_approval'"
    )
    op.drop_table("task_claims")
