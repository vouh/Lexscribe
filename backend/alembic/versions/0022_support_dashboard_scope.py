"""Separate each account's client/worker support chats and record the sender's channel."""

import sqlalchemy as sa

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = depends_on = None


def upgrade():
    op.add_column("support_threads", sa.Column("audience", sa.String(16), nullable=True))
    op.execute("""UPDATE support_threads SET audience = CASE
        WHEN user_id IN (SELECT id FROM users WHERE role = 'client') THEN 'client'
        WHEN user_id IN (SELECT id FROM users WHERE role IN ('transcriber', 'proofreader', 'certifier')) THEN 'worker'
        ELSE 'legacy' END""")
    # Old admin preview messages have no trustworthy dashboard marker. Preserve them
    # as admin-only history; never copy them into either new member conversation.
    op.alter_column("support_threads", "audience", nullable=False)
    for constraint in sa.inspect(op.get_bind()).get_unique_constraints("support_threads"):
        if constraint["column_names"] == ["user_id"]:
            op.drop_constraint(constraint["name"], "support_threads", type_="unique")
    op.create_unique_constraint("uq_support_thread_user_audience", "support_threads", ["user_id", "audience"])
    op.create_check_constraint("ck_support_thread_audience", "support_threads", "audience IN ('client', 'worker', 'legacy')")
    op.add_column("support_messages", sa.Column("from_support", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("""UPDATE support_messages SET from_support =
        (sender_id <> (SELECT user_id FROM support_threads WHERE support_threads.id = support_messages.thread_id))""")


def downgrade():
    # Merging the audience-specific rows would expose one dashboard's private chat to another.
    raise RuntimeError("Support scope cannot be downgraded by merging private conversations. Restore a reviewed backup instead.")
