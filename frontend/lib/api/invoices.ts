import { api } from "./client";
import { notifyFinancialChange } from "./financial-changes";
import { downloadFile, openDocument, type Quote } from "./production";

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
  description: string; payment_plan: "split" | "full"; valid_days: number; request_id: string; lines?: InvoiceLine[]; design?: InvoiceDesign;
};

export type InvoiceLine = { label: string; amount: string };
export type SectionType = "header" | "title" | "details" | "items" | "total" | "text" | "divider" | "spacer" | "footer";
export type Align = "left" | "center" | "right";
export type InvoiceSection = {
  id: string; type: SectionType; hidden?: boolean; align?: Align; text?: string; style?: "plain" | "band";
  columns?: number; fields?: string[]; tone?: "accent" | "line"; height?: number;
};
export type InvoiceTheme = { paper: string; ink: string; muted: string; accent: string; line: string; band: string; font: "serif" | "sans" };
export type InvoiceDesign = { theme: InvoiceTheme; blocks: InvoiceSection[] };
export type InvoiceTemplate = { ref: string; name: string; design: InvoiceDesign; builtin: boolean; thumbnail: string };
/** The order's invoice, if there is one, and what a new one starts from. */
export type OrderInvoiceState = {
  invoice: AdminInvoice | null; lines: InvoiceLine[]; design: InvoiceDesign | null; valid_days: number;
  client_id: string; client_name: string; client_email: string; matter_name: string | null; reference: string;
  price_suggestion?: {amount:string;currency:string;items:{label:string;amount:string}[]}|null;
  quote_id: string | null; suggested_amount: string; payment_plan: "split" | "full"; can_replace: boolean;
};
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const invoicesApi = {
  forOrder: (orderId: string) => api<OrderInvoiceState>(`/admin/invoices/order/${orderId}`),
  templates: () => api<{ templates: InvoiceTemplate[]; default_ref: string }>("/admin/invoices/templates"),
  saveTemplate: (name: string, design: InvoiceDesign, ref?: string) =>
    api<InvoiceTemplate>(`/admin/invoices/templates${ref ? `/${ref}` : ""}`, json(ref ? "PUT" : "POST", { name, design })),
  removeTemplate: (ref: string) => api(`/admin/invoices/templates/${ref}`, { method: "DELETE" }),
  makeDefault: (ref: string) => api("/admin/invoices/templates/default", json("PUT", { ref })),
  preview: (body: { design: InvoiceDesign; order_id?: string; lines?: InvoiceLine[]; payment_plan?: "split" | "full"; valid_days?: number }) =>
    api<{ pages: string[] }>("/admin/invoices/preview", json("POST", body)),
  file: (invoice: AdminInvoice) => openDocument(`/admin/invoices/${invoice.id}/pdf`, `${invoice.number}.pdf`),
  download: (invoice: AdminInvoice) => downloadFile(`/admin/invoices/${invoice.id}/pdf`, `${invoice.number}.pdf`),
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
