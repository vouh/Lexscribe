/**
 * Typed client for the FastAPI Central Platform Core.
 * Owner: shared (Dev 1 leads). Changes here need cross-review from both developers.
 * TODO: generate types from the backend OpenAPI schema (e.g. openapi-typescript) once endpoints exist.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/**
 * Proposed public quote contract for the FastAPI team.
 * POST /api/v1/public/quotes/estimate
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
  return api<QuoteEstimateResponse>("/public/quotes/estimate", {
    method: "POST",
    body: JSON.stringify(input),
  }).then((result) => {
    if (
      !result ||
      typeof result.quote_id !== "string" ||
      !result.quote_id.trim() ||
      !Number.isSafeInteger(result.total_amount_minor) ||
      result.total_amount_minor < 0 ||
      typeof result.currency !== "string" ||
      !/^[A-Z]{3}$/.test(result.currency) ||
      typeof result.delivery_estimate !== "string" ||
      !result.delivery_estimate.trim() ||
      typeof result.expires_at !== "string" ||
      Number.isNaN(Date.parse(result.expires_at))
    ) {
      throw new ApiError(502, "The estimate service returned an invalid response.");
    }
    return result;
  });
}

/** Proposed public lead-capture contract. POST /api/v1/public/enquiries */
export type PublicEnquiryRequest = {
  name: string;
  firm: string;
  email: string;
  phone?: string;
  message: string;
};

export function submitPublicEnquiry(input: PublicEnquiryRequest) {
  return api<{ enquiry_id: string; status: "received" }>("/public/enquiries", {
    method: "POST",
    body: JSON.stringify(input),
  }).then((result) => {
    if (result?.status !== "received" || typeof result.enquiry_id !== "string" || !result.enquiry_id.trim()) {
      throw new ApiError(502, "The enquiry service did not confirm receipt.");
    }
    return result;
  });
}

/** Proposed registration contract. Role assignment and verification policy stay server-owned. */
export type PublicRegistrationRequest = { name: string; email: string; password: string };

export function registerPublicClient(input: PublicRegistrationRequest) {
  return api<{ verification_required: true }>("/public/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function verifyPublicRegistration(email: string, code: string) {
  return api<{ verified: true }>("/public/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

export function resendPublicVerification(email: string) {
  return api<{ accepted: true }>("/public/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function completePasswordReset(token: string, newPassword: string) {
  return api<{ password_updated: true }>("/public/auth/password-reset/complete", {
    method: "POST",
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

export type AppRole = "client" | "worker" | "admin";

export type PublicAuthSession = {
  authenticated: true;
  role: AppRole;
  display_name: string;
  email: string;
};

/** The API validates the HttpOnly session cookie; no browser-stored bearer token is used. */
export function getPublicAuthSession() {
  return api<PublicAuthSession>("/public/auth/session");
}

export function signOutPublicSession() {
  return api<{ signed_out: true }>("/public/auth/sign-out", { method: "POST", body: JSON.stringify({}) });
}

export function startPublicSignIn(email: string, password: string, portal: "client" | "staff") {
  return api<{ challenge_id: string }>("/public/auth/sign-in", {
    method: "POST",
    body: JSON.stringify({ email, password, portal }),
  });
}

/** The backend establishes an HttpOnly session cookie after verifying MFA. */
export function verifySignInMfa(challengeId: string, code: string, portal: "client" | "staff") {
  return api<{ role: AppRole }>("/public/auth/verify-mfa", {
    method: "POST",
    body: JSON.stringify({ challenge_id: challengeId, code, portal }),
  });
}

export function requestPasswordReset(email: string) {
  return api<{ accepted: true }>("/public/auth/password-reset", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function getGoogleAuthorizationUrl() {
  return api<{ authorization_url: string }>("/public/auth/google/authorize");
}

/** Full client intake submitted with a quote; the backend owns all pricing and state. */
export type ClientOrderIntake = {
  contact: { name: string; email: string; billing_email?: string; firm?: string };
  matter: { name: string; cause_number?: string; court?: string; county?: string; case_type: string };
  transcript: { type: string; certified: boolean; verbatim_style: string; proceeding: string; will_be_filed?: boolean };
  recording: { audio_minutes: number; speaker_count: number; audio_quality: string; heavy_accents: boolean; language: string; timestamping: boolean };
  delivery: { turnaround: string; deadline?: string; format: string };
  sensitive_data: { redaction_request: string; redaction_decision?: string };
  ai_consent: "authorized" | "declined";
  nda_required: boolean;
  notes?: string;
};

export type CreateClientOrderResponse = {
  order_id: string;
  status: string;
  next_payment: { phase: "full" | "deposit" | "balance"; amount_minor: number; currency: string } | null;
};

export function createClientOrder(quoteId: string, intake: ClientOrderIntake) {
  return api<CreateClientOrderResponse>("/client/orders", {
    method: "POST",
    body: JSON.stringify({ quote_id: quoteId, intake }),
  });
}

/** Proposed direct-to-storage media upload handshake for the client portal. */
export type MediaUploadUrlResponse = {
  media_id: string;
  upload_url: string;
  method: "PUT";
  headers: Record<string, string>;
  expires_at: string;
};

export type MediaUploadCompleteResponse = {
  media_id: string;
  upload_status: string;
  scan_status: string;
};

export type OrderMediaStatus = {
  media_id: string;
  upload_status: string;
  scan_status: string;
};

export type ClientOrderDetailResponse = {
  order_id: string;
  matter_name: string;
  transcript_type: string;
  certification: string;
  proceeding: string;
  status: string;
  status_label: string;
  due_at: string | null;
  created_at: string;
  total_amount_minor: number;
  currency: string;
  payment: {
    status: string;
    paid_amount_minor: number;
    balance_due_minor: number;
    next_payment: { phase: "full" | "deposit" | "balance"; amount_minor: number; currency: string } | null;
  };
  timeline: { status: string; label: string; changed_at: string | null; current: boolean }[];
  media_files: OrderMediaStatus[];
  deliverables: { deliverable_id: string; name: string; format: string; approved: boolean; available: boolean }[];
  revision_allowed: boolean;
};

export type ClientOrderSummary = Pick<ClientOrderDetailResponse,
  "order_id" | "matter_name" | "transcript_type" | "proceeding" | "status" | "status_label" | "due_at" | "created_at" | "total_amount_minor" | "currency"
>;

export type ClientOrdersResponse = { items: ClientOrderSummary[]; next_cursor: string | null };

export function getClientOrders(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return api<ClientOrdersResponse>(`/client/orders${query}`);
}

export function requestMediaUploadUrl(orderId: string, input: {
  client_file_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
}) {
  return api<MediaUploadUrlResponse>(`/client/orders/${encodeURIComponent(orderId)}/media/upload-url`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function completeMediaUpload(orderId: string, mediaId: string) {
  return api<MediaUploadCompleteResponse>(`/client/orders/${encodeURIComponent(orderId)}/media/${encodeURIComponent(mediaId)}/complete`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function getClientOrderDetail(orderId: string) {
  return api<ClientOrderDetailResponse>(`/client/orders/${encodeURIComponent(orderId)}`);
}

export type ClientInvoice = {
  invoice_id: string;
  order_id: string;
  matter_name: string;
  phase: "full" | "deposit" | "balance" | string;
  amount_minor: number;
  currency: string;
  status: string;
  issued_at: string | null;
  downloadable: boolean;
};

export type ClientInvoicesResponse = { items: ClientInvoice[]; next_cursor: string | null };

export function getClientInvoices(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return api<ClientInvoicesResponse>(`/client/invoices${query}`);
}

/** Editable identity fields are limited to client profile data; role, email, and MFA are server-owned. */
export type ClientProfileResponse = {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  firm_name: string | null;
  billing_email: string | null;
  mfa_enabled: boolean;
};

export type UpdateClientProfileRequest = {
  full_name: string;
  phone: string | null;
  firm_name: string | null;
  billing_email: string | null;
};

export function getClientProfile() {
  return api<ClientProfileResponse>("/client/profile");
}

export function updateClientProfile(input: UpdateClientProfileRequest) {
  return api<ClientProfileResponse>("/client/profile", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export type CheckoutResponse = { checkout_url: string; amount_minor: number; currency: string };

export function createOrderCheckout(orderId: string, returnUrls: { success_url: string; cancel_url: string }) {
  return api<CheckoutResponse>(`/client/orders/${encodeURIComponent(orderId)}/checkout`, {
    method: "POST",
    body: JSON.stringify(returnUrls),
  });
}

export type DownloadLinkResponse = { download_url: string; expires_at: string };

export function requestOrderDownload(orderId: string) {
  return api<DownloadLinkResponse>(`/client/orders/${encodeURIComponent(orderId)}/download`, { method: "POST", body: JSON.stringify({}) });
}

export function requestDeliverableDownload(orderId: string, deliverableId: string) {
  return api<DownloadLinkResponse>(`/client/orders/${encodeURIComponent(orderId)}/deliverables/${encodeURIComponent(deliverableId)}/download-url`, {
    method: "POST",
    body: JSON.stringify({}),
  });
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
