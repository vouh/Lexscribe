"""An admin pushes each finished transcript to the client."""

import sqlalchemy as sa

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = depends_on = None


def upgrade():
    op.add_column("delivery_versions", sa.Column("pushed_at", sa.DateTime(timezone=True)))
    # Clients could already open everything on delivered orders.
    op.execute(
        "UPDATE delivery_versions SET pushed_at = created_at WHERE order_id IN "
        "(SELECT id FROM orders WHERE status IN ('delivered', 'settlement_eligible')) "
        "OR order_id IN (SELECT order_id FROM revision_requests)"
    )


def downgrade():
    op.drop_column("delivery_versions", "pushed_at")
