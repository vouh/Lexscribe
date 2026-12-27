"""Every order is paid half before the work and half after it."""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = depends_on = None


def upgrade():
    op.execute("UPDATE quotes SET payment_plan = 'split' WHERE payment_plan = 'bespoke'")
    # Quotes nobody has started paying move to the new terms. Paid ones keep theirs.
    op.execute(
        "UPDATE quotes SET payment_plan = 'split' "
        "WHERE payment_plan = 'full' AND payment_status = 'unpaid' AND checkout_session_id IS NULL"
    )


def downgrade():
    op.execute("UPDATE quotes SET payment_plan = 'bespoke' WHERE payment_plan = 'split'")
