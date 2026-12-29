import type { Quote } from "@/lib/api/production";
import { PAYMENT_LABEL, words } from "@/lib/order-labels";

export const documentKind = (quote: Quote) => quote.document_type ?? (quote.payment_status === "paid" ? "receipt" : !quote.accepted_at && quote.payment_status === "unpaid" ? "quotation" : "invoice");
export const documentLabel = (quote: Quote) => ({ quotation: "Quotation", invoice: "Invoice", receipt: "Receipt" })[documentKind(quote)];
export const billingStatus = (quote: Quote) => documentKind(quote) === "quotation" ? quote.expired ? "Expired quotation" : "Quotation" : PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status);
