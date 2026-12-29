"""A database sequence reserves collision-free short codes, including concurrent inserts."""

from sqlalchemy import Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.billing_codes import billing_code

from .base import Base


class BillingNumber(Base):
    __tablename__ = "billing_numbers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)


def next_billing_code(context):
    number = context.connection.execute(BillingNumber.__table__.insert().values()).inserted_primary_key[0]
    return billing_code(number)
