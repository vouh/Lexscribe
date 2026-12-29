import { api } from "./client";
import { notifyFinancialChange } from "./financial-changes";
import type { Quote } from "./production";

export type AdminInvoice = {
  id: string; number: string; order_id: string; reference: string; matter_name: string;
  client_id: string; client_name: string; client_email: string; description: string; created_at: string;
  quote: Quote; expired: boolean; email_configured: boolean;
  delivery: { status: "not_sent" | "queued" | "sent"; requested_at: string | null; sent_at: string | null };
};
export type InvoiceOptions = {
  clients: { id: string; name: string; email: string }[];
  orders: { id: string; client_id: string; reference: string; matter_name: string; quote_id: string | null; amount: string; payment_plan: "split" | "full" }[];
};
export type InvoiceInput = {
  client_id: string; order_id: string; current_quote_id: string | null; amount: string;
  description: string; payment_plan: "split" | "full"; valid_days: number; request_id: string;
};

export const invoicesApi = {
  list: (search: string, status: string, page: number, period = "") => api<{ items: AdminInvoice[]; has_more: boolean }>(`/admin/invoices?${new URLSearchParams({ q: search, status, offset: String(page * 50) })}&${period}`),
  options: () => api<InvoiceOptions>("/admin/invoices/options"),
  get: (id: string) => api<AdminInvoice>(`/admin/invoices/${id}`),
  create: async (body: InvoiceInput) => {
    const invoice = await api<AdminInvoice>("/admin/invoices", { method: "POST", body: JSON.stringify(body) });
    notifyFinancialChange({ orderId: body.order_id });
    return invoice;
  },
  send: (id: string, requestId: string) => api<AdminInvoice>(`/admin/invoices/${id}/send`, { method: "POST", body: JSON.stringify({ request_id: requestId }) }),
};
