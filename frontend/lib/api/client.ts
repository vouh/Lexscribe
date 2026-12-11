/**
 * Typed client for the FastAPI Central Platform Core.
 * Owner: shared (Dev 1 leads). Changes here need cross-review from both developers.
 * TODO: generate types from the backend OpenAPI schema (e.g. openapi-typescript) once endpoints exist.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/**
 * Proposed client quote contract for the FastAPI team.
 * POST /api/v1/client/quotes/estimate
 * Prices and delivery dates must always come from the backend.
 */
export type QuoteEstimateRequest = {
  audio_minutes: number;
  speaker_count: number;
  audio_quality: "good" | "mixed" | "poor";
  heavy_accents: boolean;
  transcript_type: "texas_ufm" | "federal" | "plain_verbatim";
  verbatim_style: "true" | "clean";
  timestamping: boolean;
  turnaround: "standard" | "expedited" | "rush" | "same_day";
};

/** Client-safe response: no payroll split, margins, or internal surcharge detail. */
export type QuoteEstimateResponse = {
  quote_id: string;
  total_amount_minor: number;
  currency: string;
  delivery_estimate: string;
  expires_at: string;
};

export function requestQuoteEstimate(input: QuoteEstimateRequest) {
  return api<QuoteEstimateResponse>("/client/quotes/estimate", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Proposed order contract. Acceptance must revalidate expiry and price server-side. */
export type AcceptQuoteResponse = { order_id: string; payment_url?: string };

export function acceptQuote(quoteId: string) {
  return api<AcceptQuoteResponse>(`/client/quotes/${encodeURIComponent(quoteId)}/accept`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export type DownloadLinkResponse = { download_url: string; expires_at: string };

export function requestOrderDownload(orderId: string) {
  return api<DownloadLinkResponse>(`/client/orders/${encodeURIComponent(orderId)}/download`, { method: "POST", body: JSON.stringify({}) });
}

export function requestInvoiceDownload(invoiceId: string) {
  return api<DownloadLinkResponse>(`/client/invoices/${encodeURIComponent(invoiceId)}/download`, { method: "POST", body: JSON.stringify({}) });
}

export function requestRevision(orderId: string, message: string) {
  return api<{ request_id: string }>(`/client/orders/${encodeURIComponent(orderId)}/revisions`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    credentials: "include",
  });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return res.json() as Promise<T>;
}
