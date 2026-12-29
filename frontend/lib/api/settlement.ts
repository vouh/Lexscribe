import { api } from "./client";
export type SettlementLine = { id: string; worker_id: string; expert: string; currency: string; payout_currency: string; ready: string; balance: string; held: string; disputed: string; original_amount: string; rate: string | null; rate_source: string | null; fee: string; payout_amount: string | null };
export type Settlement = { id: string; month: string; status: "draft" | "closed" | "approved" | "paid"; transfer_reference: string | null; lines: SettlementLine[] };
export type SettlementRate = { currency: string; payout_currency: string; rate: string; fee: string; source: string };
export const settlementApi = {
  list: () => api<Settlement[]>("/admin/settlements"),
  mine: () => api<Settlement[]>("/worker/settlements"),
  create: (month: string) => api<Settlement>("/admin/settlements", { method: "POST", body: JSON.stringify({ month }) }),
  action: (id: string, action: string, transfer_reference?: string) => api<Settlement>(`/admin/settlements/${id}/${action}`, { method: "POST", ...(transfer_reference ? { body: JSON.stringify({ transfer_reference }) } : {}) }),
  rates: (id: string, rates: SettlementRate[]) => api<Settlement>(`/admin/settlements/${id}/rates`, { method: "PUT", body: JSON.stringify({ rates }) }),
};
