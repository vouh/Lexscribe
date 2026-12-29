import { intakeReferral } from "@/lib/intake-referral";
import { api, API_URL } from "./client";
import { monthHeaders } from "@/lib/site-month-state";

export type Quote = {
  /** `amount` is null for staff whose role does not show client prices. */
  id: string; amount: string | null; currency: string; expires_at: string; accepted_at: string | null; payment_status: string;
  billing_code?: string; document_type?: "quotation" | "invoice" | "receipt"; expired?: boolean;
  /** What the client pays next; null when nothing is owed. `later` is what remains after it. */
  next_payment: { stage: "deposit" | "balance" | "full"; amount: string; later: string | null; payable: boolean } | null;
  payment_plan: "full" | "split"; breakdown: Record<string, unknown>;
};
export type Intake = Record<string, string | number | boolean | null | unknown[] | Record<string, unknown>>;
export type Volume = { number: number; first_page: number; last_page: number };
export type Attachment = { id: string; name: string; size_bytes: number };
export type Delivery = { id: string; version: number; created_at: string; redacted: boolean; volumes: Volume[]; attachments: Attachment[]; formats: ("pdf" | "docx")[]; template?: string | null; pushed_at: string | null; emailed_at: string | null };
export type Order = {
  billing_codes?: string[];
  id: string; reference: string; matter_name: string; status: string; stage: string; created_at: string;
  transcript_type: string; delivery_tier: string;
  client_can_open?:boolean; commercial_gate_required: boolean; quote: Quote | null; intake?: Intake | null;
  media: { id: string; kind: string; mime_type: string; scan_status: string; duration_seconds: number | null; size_bytes: number }[];
  deliveries?: Delivery[];
  timeline?: { label: string; at: string }[];
  revisions?: { id: string; reason: string; status: string; decision_notes: string | null }[];
};
export type Estimate = {
  bespoke: boolean; reason: string | null; amount?: string; currency?: string; rate_per_minute?: string;
  items?: { label: string; rate: string }[];
};
export type Invoice = { reference: string; order_name?: string; client: string; receipt: boolean; quote: Quote; invoice_number?: string; description?: string | null; issued_at?: string };
export type UploadKind = "recording" | "reference" | "transcript";
export type SignedOrderUpload = { multipart?: boolean; part_size?: number; parts?: number; id: string; url: string; headers: Record<string, string> };

export const acceptedFiles = (kind: UploadKind) => kind === "recording" ? ".mp3,.wav,.m4a,.ogg,.webm,.mp4" : ".pdf,.docx";

const json = (body: unknown) => ({ body: JSON.stringify(body) });

/** Browsers report several names (or none) for the same audio type, so the extension decides. */
const MIME_BY_EXTENSION: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export function uploadMime(file: File): string {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "mp4" || extension === "webm") return `${file.type.startsWith("audio/") ? "audio" : "video"}/${extension}`;
  const mime = MIME_BY_EXTENSION[extension];
  if (!mime) throw new Error("Use an MP3, WAV, M4A, OGG, WebM or MP4 recording, or a PDF or DOCX document.");
  return mime;
}

/** fetch() can't report upload progress, so the file itself goes through XMLHttpRequest. */
export function putUpload(url: string, headers: Record<string, string>, file: Blob, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const failed = () => reject(new Error("The upload failed. Check your connection and try again."));
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : failed());
    request.onerror = failed;
    request.send(file);
  });
}

export async function putSignedUpload(id: string, signed: SignedOrderUpload, file: File, onProgress: (percent: number) => void, prefix = `/client/orders/${id}/uploads`) {
    if (signed.multipart && signed.part_size && signed.parts) {
      for (let part = 1; part <= signed.parts; part++) {
        const start = (part - 1) * signed.part_size;
        let failure: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const { url } = await api<{ url: string }>(`${prefix}/${signed.id}/parts/${part}`);
            const chunk = file.slice(start, Math.min(start + signed.part_size, file.size));
            await putUpload(url, {}, chunk, pct => onProgress(Math.round((start + chunk.size * pct / 100) / file.size * 100)));
            failure = undefined; break;
          } catch (error) { failure = error; }
        }
        if (failure) throw failure;
      }
    } else await putUpload(signed.url, signed.headers, file, onProgress);
}

export const productionApi = {
  orders: () => api<Order[]>("/client/orders"),
  order: (id: string) => api<Order>(`/client/orders/${id}`),
  invoiceFile: (id: string) => openDocument(`/client/orders/${id}/invoice/pdf`, "invoice.pdf"),
  estimate: (body: Intake) => api<Estimate>("/public/estimate", { method: "POST", ...json(body) }),
  create: (body: Intake) => api<Order>("/client/orders", { method: "POST", ...json({ ...body, intake_token: intakeReferral() }) }),
  checkout: (id: string) => api<{ url: string }>(`/client/orders/${id}/checkout`, { method: "POST" }),
  acceptQuotation: (id: string, quoteId: string) => api<Quote>(`/client/orders/${id}/accept-quotation`, { method: "POST", ...json({ quote_id: quoteId }) }),
  /** Asks the server to check with Stripe. */
  confirmPayment: (id: string) => api<{ status: "paid" | "processing" | "unpaid" }>(`/client/orders/${id}/confirm-payment`, { method: "POST" }),
  simulatePayment: (id: string) => api(`/client/orders/${id}/simulate-payment`, { method: "POST" }),
  revision: (id: string, reason: string) => api(`/client/orders/${id}/revisions`, { method: "POST", ...json({ reason }) }),
  invoice: (id: string) => api<Invoice>(`/client/orders/${id}/invoice`),
  verifyUpload: (id: string, mediaId: string) => api<{ scan_status: string; duration_seconds?: number | null }>(`/client/orders/${id}/uploads/${mediaId}/complete`, { method: "POST" }),
  removeUpload: (id: string, mediaId: string) => api(`/client/orders/${id}/uploads/${mediaId}`, { method: "DELETE" }),
  /** A link to play an uploaded recording. It stops working after a few minutes. */
  playUpload: (id: string, mediaId: string) => api<{ url: string }>(`/client/orders/${id}/uploads/${mediaId}/play`),
  startUpload: (id: string, file: File, kind: UploadKind) => api<SignedOrderUpload>(`/client/orders/${id}/uploads`,
    { method: "POST", ...json({ filename: file.name, mime_type: uploadMime(file), size_bytes: file.size, kind }) }),
  upload: async (id: string, file: File, kind: UploadKind, onProgress: (percent: number) => void) => {
    const signed = await productionApi.startUpload(id, file, kind);
    await putSignedUpload(id, signed, file, onProgress);
    return productionApi.verifyUpload(id, signed.id);
  },
};

/** Fetch a protected file and hand it to the browser under the name the server gave it. */
export async function downloadFile(path: string, fallbackName: string) {
  const response = await fetch(`${API_URL}/api/v1${path}`, { credentials: "include", headers: monthHeaders(path) });
  if (!response.ok) throw new Error("The download failed. Refresh the page and try again.");
  saveFile(await response.blob(), response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName);
}

export function saveFile(data: Blob, name: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadAttachment = (orderId: string, deliveryId: string, file: Attachment) =>
  downloadFile(`/client/orders/${orderId}/deliveries/${deliveryId}/attachments/${file.id}`, file.name);

/** An uploaded PDF or Word file, for showing on screen. */
export const uploadDocument = (orderId: string, mediaId: string, name: string) => openDocument(`/client/orders/${orderId}/uploads/${mediaId}/view`, name);

export async function openDocument(path: string, name: string): Promise<File> {
  const response = await fetch(`${API_URL}/api/v1${path}`, { credentials: "include", headers: monthHeaders(path) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.detail ?? "The document couldn't be opened. Refresh the page and try again.");
  return new File([await response.blob()], name);
}

/** The file itself, for showing on screen. Recorded as viewed, not downloaded. */
export async function deliveryFile(orderId: string, deliveryId: string, format: "pdf" | "docx"): Promise<ArrayBuffer> {
  const response = await fetch(`${API_URL}/api/v1/client/orders/${orderId}/deliveries/${deliveryId}/${format}?view=true`, { credentials: "include", headers: monthHeaders(`/client/orders/${orderId}`) });
  if (!response.ok) throw new Error("The document couldn't be opened. Refresh the page and try again.");
  return response.arrayBuffer();
}

export function downloadDelivery(orderId: string, reference: string, delivery: Pick<Delivery, "id" | "version">, format: "pdf" | "docx", redacted = false, volume?: number) {
  const query = `redacted=${redacted}${volume ? `&volume=${volume}` : ""}`;
  // The header is hidden from scripts across origins, so build the same name here as well.
  const name = `${reference}-v${delivery.version}${volume ? `-vol${volume}` : ""}${redacted ? "-redacted" : ""}.${format}`;
  return downloadFile(`/client/orders/${orderId}/deliveries/${delivery.id}/${format}?${query}`, name);
}
