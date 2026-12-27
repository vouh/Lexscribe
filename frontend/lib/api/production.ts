import { api, API_URL } from "./client";

export type Quote = { id: string; amount: string; currency: string; expires_at: string; payment_status: string; payment_plan: "full" | "bespoke"; breakdown: Record<string, unknown> };
export type Intake = Record<string, string | number | boolean | null | unknown[] | Record<string, unknown>>;
export type Order = {
  id: string; reference: string; matter_name: string; status: string; created_at: string;
  commercial_gate_required: boolean; quote: Quote | null; intake?: Intake | null;
  media: { id: string; kind: string; mime_type: string; scan_status: string; duration_seconds: number | null; size_bytes: number }[];
  deliveries?: { id: string; version: number; created_at: string; redacted: boolean }[];
  revisions?: { id: string; reason: string; status: string; decision_notes: string | null }[];
};
const json = (body: unknown) => ({ body: JSON.stringify(body) });
export const productionApi = {
  orders: () => api<Order[]>("/client/orders"),
  order: (id: string) => api<Order>(`/client/orders/${id}`),
  create: (body: Intake) => api<Order>("/client/orders", { method: "POST", ...json(body) }),
  checkout: (id: string) => api<{ url: string }>(`/client/orders/${id}/checkout`, { method: "POST" }),
  revision: (id: string, reason: string) => api(`/client/orders/${id}/revisions`, { method: "POST", ...json({ reason }) }),
  invoice: (id: string) => api<{ reference: string; client: string; receipt: boolean; quote: Quote }>(`/client/orders/${id}/invoice`),
  upload: async (id: string, file: File, kind: "recording" | "reference" | "transcript") => {
    const signed = await api<{ id: string; url: string; headers: Record<string, string> }>(`/client/orders/${id}/uploads`,
      { method: "POST", ...json({ filename: file.name, mime_type: file.type, size_bytes: file.size, kind }) });
    const response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: file });
    if (!response.ok) throw new Error("The upload failed. Please try again.");
    return api(`/client/orders/${id}/uploads/${signed.id}/complete`, { method: "POST" });
  },
};
export async function downloadDelivery(orderId: string, versionId: string, format: "pdf" | "docx", redacted = false) {
  const response = await fetch(`${API_URL}/api/v1/client/orders/${orderId}/deliveries/${versionId}/${format}?redacted=${redacted}`, { credentials: "include" });
  if (!response.ok) throw new Error(await response.text());
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url; link.download = `transcript${redacted ? "-redacted" : ""}.${format}`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
