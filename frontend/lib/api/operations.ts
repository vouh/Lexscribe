/** Admin operations and account endpoints. Mirrors backend/app/api/v1/operations.py and account.py. */

import { api } from "./client";
import type { Order, Quote } from "./production";

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export type AdminOverview = {
  orders_by_status: Record<string, number>;
  needs_attention: { label: string; count: number; href: string }[];
  deadlines: { order_id: string; reference: string; role: string; worker: string | null; due_at: string; overdue: boolean }[];
  revenue: { month: string; amount: string; currency: string }[];
  payroll: Record<string, string>[];
};
export type Margin = {
  price: string | null; currency: string | null; costs: { currency: string; amount: string }[]; margin: string | null; margin_pct: number | null;
};
export type MarginRow = Margin & { order_id: string; reference: string; status: string; payment_status: string | null };
export type AuditRow = {
  id: string; actor: string; action: string; entity_type: string; entity_id: string; details: Record<string, unknown> | null; created_at: string;
};
export type AdminOrder = Omit<Order, "revisions"> & {
  client: { name: string; email: string };
  tasks: { id: string; role: string; status: string; worker: string | null; due_at: string; pay: string; currency: string }[];
  quotes: Quote[];
  revisions: { id: string; reason: string; status: string; decision_notes: string | null; created_at: string }[];
  margin: Margin;
  history: AuditRow[];
};
export type PayrollRow = {
  id: string; order_id: string; reference: string; worker_id: string; worker: string; role: string; currency: string; amount: string;
  retained: string; release_at: string | null; status: string; paid_at: string | null;
};
export type QuoteRules = { tier_multipliers: Record<string, string>; surcharges: Record<string, string> };
export type NotificationTemplate = { kind: string; audience: string; title: string; body: string; email: boolean; customized: boolean };
export type RuleSpec = { transcript_type: string; version: number; label: string; source: string; rules: Record<string, unknown> };
export type AccountProfile = { email: string; full_name: string; username: string; role: string; created_at: string };
export type NotificationFeed = {
  unread: number;
  has_more?: boolean;
  items: { id: string; kind: string; title: string; body: string; href: string | null; created_at: string; read: boolean }[];
};

export const operationsApi = {
  overview: () => api<AdminOverview>("/admin/overview"),
  orders: () => api<Order[]>("/admin/orders"),
  order: (id: string) => api<AdminOrder>(`/admin/orders/${id}`),
  issueQuote: (id: string, body: { amount: string; reason: string; payment_plan: string }) =>
    api(`/admin/orders/${id}/quote`, json("POST", body)),
  setStage: (id: string, stage: string) => api<Order>(`/admin/orders/${id}/stage`, json("PUT", { stage })),
  pushToClient: (id: string) => api<Order>(`/admin/orders/${id}/push`, json("POST")),
  approveIntake: (id: string) => api(`/admin/orders/${id}/approve-intake`, json("POST")),
  protectIdentities: (id: string, protected_identities: Record<string, string>) =>
    api(`/admin/tasks/orders/${id}`, json("PATCH", { protected_identities })),
  decideRevision: (id: string, approve: boolean, notes: string) =>
    api(`/admin/revisions/${id}/decide`, json("POST", { approve, notes })),
  margins: () => api<MarginRow[]>("/admin/margins"),
  audit: (query: string) => api<{ total: number; items: AuditRow[] }>(`/admin/audit?${query}`),
  payroll: () => api<PayrollRow[]>("/admin/payroll"),
  releaseRetention: () => api("/admin/payroll/release-retention", json("POST")),
  rules: () => api<RuleSpec[]>("/admin/rules"),
  pricing: () => api<{ quote_rules: QuoteRules }>("/public/pricing"),
  saveQuoteRules: (rules: QuoteRules) => api("/admin/commercial-settings/quote-rules", json("PUT", rules)),
  templates: () => api<NotificationTemplate[]>("/admin/notification-templates"),
  saveTemplate: (kind: string, body: { title: string; body: string; email: boolean }) =>
    api<NotificationTemplate[]>(`/admin/notification-templates/${kind}`, json("PUT", body)),
  restoreTemplate: (kind: string) => api<NotificationTemplate[]>(`/admin/notification-templates/${kind}`, json("DELETE")),
};

export const accountApi = {
  profile: () => api<AccountProfile>("/account/profile"),
  updateProfile: (body: { full_name: string; username: string }) => api<AccountProfile>("/account/profile", json("PATCH", body)),
  notifications: (limit = 20, offset = 0) => api<NotificationFeed>(`/account/notifications?limit=${limit}&offset=${offset}`),
  read: (id: string) => api(`/account/notifications/${id}/read`, json("POST")),
  readAll: () => api("/account/notifications/read-all", json("POST")),
};
