/** Admin operations and account endpoints. Mirrors backend/app/api/v1/operations.py and account.py. */

import { api } from "./client";
import { notifyFinancialChange } from "./financial-changes";
import type { Order, Quote } from "./production";

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export type AdminOverview = {
  orders_by_status: Record<string, number>;
  needs_attention: { label: string; count: number; href: string }[];
  deadlines: { order_id: string; reference: string; role: string; worker: string | null; due_at: string; overdue: boolean }[];
  kpis: { orders: number; received: string; still_to_pay: string; transcriptions_active: number; transcriptions_completed: number };
  unit: "day" | "month";
  /** `received_total` adds up from the start of the chosen period. */
  timeline: { date: string; orders: number; started: number; completed: number; received: string; received_total: string }[];
  payroll: Record<string, string>[];
};
export type Margin = {
  price: string | null; currency: string | null; costs: { currency: string; amount: string }[]; margin: string | null; margin_pct: number | null;
};
export type MarginRow = Margin & { order_id: string; reference: string; status: string; payment_status: string | null };
type Amounts = { currency: string; amount: string }[];
export type FinanceSummary = {
  /** `billed` and what is due cover orders placed in the period; `collected` covers payments made in it. */
  clients: { collected: string; refunded: string; test_payments: string; billed: string; billed_collected: string; due_now: string; due_later: string; awaiting: string };
  /** `paid` is for the period. The other two are balances as of now. */
  workers: { paid: Amounts; owed: Amounts; in_progress: Amounts };
  net: string;
  unit: "day" | "month";
  timeline: { date: string; received: string; paid_out: string }[];
  awaiting: { order_id: string; reference: string; client: string; currency: string; price: string; paid: string; due_now: string; due_later: string }[];
  payments_total: number;
  payments: { id: string; at: string; order_id: string; reference: string; client: string; part: string; test: boolean; currency: string; amount: string }[];
  payouts_total: number;
  payouts: { id: string; at: string; worker: string; note: string | null; currency: string; amount: string }[];
};
export type AuditRow = {
  id: string; actor: string; action: string; entity_type: string; entity_id: string; details: Record<string, unknown> | null; created_at: string;
};
/** An Audit Logs entry, with what it means in plain words. */
export type AuditEntry = AuditRow & {
  label: string;
  about: { label: string; value: string } | null;
  lines: { label: string; value: string }[];
};
/** auto: opens once it is paid. on: also before payment. off: the client can't see the file. */
export type ClientDownload = "auto" | "on" | "off";
export type AdminOrder = Omit<Order, "revisions"> & {
  client: { name: string; email: string };
  client_download: ClientDownload; client_can_open: boolean; invoice_sent: boolean;
  tasks: { id: string; role: string; status: string; worker: string | null; due_at: string; pay: string; currency: string }[];
  taskers: { task_id: string; worker_id: string; worker: string; role: string; status: string; current: boolean; pay: string | null; currency: string; due_at: string }[];
  quotes: Quote[];
  revisions: { id: string; reason: string; status: string; decision_notes: string | null; created_at: string }[];
  margin: Margin;
  history: AuditRow[];
};
/** `retained` is the part still on hold. The four parts and anything not approved add up to `amount`. */
export type PayrollRow = {
  id: string; order_id: string; reference: string; matter_name: string | null; worker_id: string; worker: string; role: string; currency: string;
  amount: string; on_balance: string; ready: string; retained: string; disputed: string; release_at: string | null; status: string; paid_at: string | null;
};
/** Worked out by the server's pay engine. `adds_up` is false when the stored balance and the records disagree. */
export type PayAccount = {
  currency: string; in_progress: string; disputed: string; held: string; ready: string; on_balance: string; corrections: string;
  paid: string; balance: string; earned: string; owed: string; adds_up: boolean;
};
export type WorkerPay = PayAccount & { worker_id: string; worker: string; username: string; status: string; /** Their balance is kept in this currency. */ balance_currency: boolean };
export type PayStatement = {
  worker_id: string; worker: string; username: string; accounts: PayAccount[]; jobs: PayrollRow[];
  ledger: { id: string; at: string; kind: string; currency: string; amount: string; balance: string; note: string | null }[];
};
export type QuoteRules = { tier_multipliers: Record<string, string>; surcharges: Record<string, string> };
export type AccountProfile = { email: string; full_name: string; username: string; role: string; created_at: string };
export type NotificationFeed = {
  unread: number;
  has_more?: boolean;
  items: { id: string; kind: string; title: string; body: string; href: string | null; created_at: string; read: boolean }[];
};

export const operationsApi = {
  overview: (query: string) => api<AdminOverview>(`/admin/overview?${query}`),
  orders: () => api<Order[]>("/admin/orders"),
  order: (id: string) => api<AdminOrder>(`/admin/orders/${id}`),
  issueQuote: async (id: string, body: { amount: string; reason: string }) => {
    const quote = await api(`/admin/orders/${id}/quote`, json("POST", body));
    notifyFinancialChange({ orderId: id });
    return quote;
  },
  setStage: (id: string, stage: string) => api<Order>(`/admin/orders/${id}/stage`, json("PUT", { stage })),
  setDownload: (id: string, mode: ClientDownload) => api(`/admin/orders/${id}/client-download`, json("PUT", { mode })),
  attachFile: (id: string, deliveryId: string, file: File) =>
    api(`/admin/orders/${id}/deliveries/${deliveryId}/attachments`, {
      method: "POST", body: file, headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
    }),
  removeAttachment: (id: string, deliveryId: string, fileId: string) =>
    api(`/admin/orders/${id}/deliveries/${deliveryId}/attachments/${fileId}`, { method: "DELETE" }),
  emailFinal: (id: string) => api(`/admin/orders/${id}/email-final`, json("POST")),
  pushToClient: (id: string) => api<Order>(`/admin/orders/${id}/push`, json("POST")),
  protectIdentities: (id: string, protected_identities: Record<string, string>) =>
    api(`/admin/tasks/orders/${id}`, json("PATCH", { protected_identities })),
  decideRevision: (id: string, approve: boolean, notes: string) =>
    api(`/admin/revisions/${id}/decide`, json("POST", { approve, notes })),
  finance: (query: string) => api<FinanceSummary>(`/admin/finance?${query}`),
  margins: (query = "") => api<MarginRow[]>(`/admin/margins?${query}`),
  audit: (query: string) => api<{ total: number; items: AuditEntry[] }>(`/admin/audit?${query}`),
  payroll: (query = "") => api<PayrollRow[]>(`/admin/payroll?${query}`),
  workerPay: (query = "") => api<{ workers: WorkerPay[]; totals: PayAccount[] }>(`/admin/worker-pay?${query}`),
  payStatement: (workerId: string, query = "") => api<PayStatement>(`/admin/worker-pay/${workerId}?${query}`),
  pricing: () => api<{ quote_rules: QuoteRules }>("/public/pricing"),
  saveQuoteRules: (rules: QuoteRules) => api("/admin/commercial-settings/quote-rules", json("PUT", rules)),
};

/** Whose notifications to show: one account can use more than one dashboard. */
export type Audience = "admin" | "client" | "worker";

export const accountApi = {
  profile: () => api<AccountProfile>("/account/profile"),
  updateProfile: (body: { full_name: string; username: string }) => api<AccountProfile>("/account/profile", json("PATCH", body)),
  notifications: (audience: Audience, limit = 20, offset = 0) => api<NotificationFeed>(`/account/notifications?audience=${audience}&limit=${limit}&offset=${offset}`),
  read: (id: string) => api(`/account/notifications/${id}/read`, json("POST")),
  readAll: (audience: Audience) => api(`/account/notifications/read-all?audience=${audience}`, json("POST")),
  deleteNotifications: (ids: string[]) => api("/account/notifications/delete", json("POST", { ids })),
};
