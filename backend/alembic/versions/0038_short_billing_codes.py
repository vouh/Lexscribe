"""Stable six-character references for quotations, invoices and receipts."""

import sqlalchemy as sa

from alembic import op
from app.billing_codes import billing_code

revision = "0038"
down_revision = "0037"
branch_labels = depends_on = None


def upgrade():
    numbers = op.create_table("billing_numbers", sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True))
    op.add_column("quotes", sa.Column("billing_code", sa.String(6), nullable=True))
    quotes = sa.table("quotes", sa.column("id", sa.Uuid()), sa.column("billing_code", sa.String(6)))
    connection = op.get_bind()
    for quote_id in connection.execute(sa.select(quotes.c.id).order_by(quotes.c.id)).scalars():
        number = connection.execute(numbers.insert().values()).inserted_primary_key[0]
        connection.execute(quotes.update().where(quotes.c.id == quote_id).values(billing_code=billing_code(number)))
    op.alter_column("quotes", "billing_code", nullable=False)
    op.create_unique_constraint("uq_quotes_billing_code", "quotes", ["billing_code"])


def downgrade():
    op.drop_constraint("uq_quotes_billing_code", "quotes", type_="unique")
    op.drop_column("quotes", "billing_code")
    op.drop_table("billing_numbers")
