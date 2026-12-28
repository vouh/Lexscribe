"""Order-linked invoices use the existing locked quote and payment workflow."""

import uuid
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class InvoiceCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    client_id: uuid.UUID
    order_id: uuid.UUID
    current_quote_id: uuid.UUID | None = None
    amount: Decimal = Field(gt=0, le=1_000_000, decimal_places=2)
    description: str = Field(min_length=3, max_length=2000)
    payment_plan: Literal["split", "full"] = "split"
    valid_days: int = Field(default=14, ge=1, le=90)
    request_id: uuid.UUID


class InvoiceSend(BaseModel):
    request_id: uuid.UUID
