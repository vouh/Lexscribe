"""Order-linked invoices use the existing locked quote and payment workflow."""

import uuid
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class InvoiceLine(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    label: str = Field(min_length=1, max_length=500)
    amount: Decimal = Field(ge=0, le=1_000_000, decimal_places=2)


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
    lines: list[InvoiceLine] = Field(default=[], max_length=40)
    design: dict | None = None

    @model_validator(mode="after")
    def lines_add_up(self):
        if self.lines and sum(line.amount for line in self.lines) != self.amount:
            raise ValueError("The lines must add up to the total")
        return self


class InvoicePreview(BaseModel):
    """What is typed so far. Unfinished lines are fine here."""

    design: dict
    order_id: uuid.UUID | None = None
    lines: list[dict] = Field(default=[], max_length=40)
    payment_plan: Literal["split", "full"] = "split"
    valid_days: int = Field(default=14, ge=1, le=90)


class TemplateIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=80)
    design: dict


class DefaultTemplateIn(BaseModel):
    ref: str = Field(max_length=80)


class InvoiceSend(BaseModel):
    request_id: uuid.UUID
