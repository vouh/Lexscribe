/** Working months, the finance calendar and analytics. Mirrors backend/app/api/v1/analytics.py. */

import { api } from "./client";

export type WorkingMonth = { id: string; name: string; start: string; /** The last day, included. */ end: string };
export type WorkingMonthTotals = WorkingMonth & { orders: number; collected: string; refunded: string; paid: string; kept: string };
export type CalendarEvent = { id: string; kind: "order" | "payment" | "payout" | "task" | "delivery" | "activity"; label: string; name: string; at: string; amount: string | null; currency: string | null; href: string | null; person: string | null; working_month: string };
export type FinanceCalendar = { month: WorkingMonth; months: WorkingMonth[]; days: Record<string, { collected: string; paid: string; orders: number; events: CalendarEvent[] }> };
export type Metric = {
  key: string; label: string; kind: "money" | "count" | "percent" | "hours" | "score"; value: string | number | null; before: string | number | null;
  /** Percent change. `better` says which direction is good news. */ change: number | null; better: "up" | "down" | null;
};
export type Finding = { id: string; tone: "bad" | "warning" | "good" | "info"; title: string; text: string; action: string | null; href: string | null };
export type Analytics = {
  period: { name: string | null; before: string | null; compared: boolean; days_left: number };
  metrics: Metric[];
  findings: Finding[];
  graphs: { title: string; kind: "money" | "count"; labels: string[]; short: string[]; series: { label: string; values: number[] }[] }[];
  forecast: { expected: string; low: string; high: string } | null;
  clients: { client: string; amount: string; share: number }[] | null;
  orders: { id: string; name: string; price: string; profit: string; pct: number | null }[] | null;
  workers: { id: string; worker: string; done: number; on_time: number | null; score: number | null; not_passed: number; working: number; late: number }[] | null;
};
export type Wording = { available: boolean; texts: Record<string, string> };

export const analyticsApi = {
  months: () => api<WorkingMonth[]>("/admin/working-months"),
  calendar: (tz: string, month?: string) => api<FinanceCalendar>(`/admin/finance/calendar?${new URLSearchParams({ tz, ...(month ? { month } : {}) })}`),
  /** `area` is money only, or everything the person may see. */
  analyse: (area: "finance" | "all", query: string) => api<Analytics>(`/admin/${area === "finance" ? "finance/" : ""}analytics?${query}`),
  wording: (area: "finance" | "all", query: string) => api<Wording>(`/admin/${area === "finance" ? "finance/" : ""}analytics/wording?${query}`),
};
