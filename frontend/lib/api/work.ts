import { api } from "./client";
import type { AssignmentStatus } from "./worker-types";

export type DocumentFormat = "pdf" | "docx";
/** What the client asked for, what must change, and the files when the job is a document. */
export type Brief = {
  document_work: boolean; status: AssignmentStatus; reference: string; matter_name: string;
  client_notes: string; return_note: string | null; revision: { reason: string; notes: string | null } | null;
  originals: { id: string; format: DocumentFormat; size_bytes: number }[];
  finished: { format: DocumentFormat; name: string; size_bytes: number; uploaded_at: string | null }[];
  can_edit: boolean;
};
export type StartOptions = { role: "transcriber" | "proofreader"; document_work: boolean; workers: { id: string; name: string; warnings?:string[]; workload?:number; skill_level?:string }[]; not_eligible: number };

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const workApi = {
  brief: (taskId: string) => api<Brief>(`/work/${taskId}`),
  upload: (taskId: string, file: File) => api<Brief>(`/work/${taskId}/finished`, {
    method: "PUT", body: file, headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
  }),
  remove: (taskId: string, format: DocumentFormat) => api<Brief>(`/work/${taskId}/finished/${format}`, { method: "DELETE" }),
  submit: (taskId: string) => api<Brief>(`/work/${taskId}/submit`, json("POST", { checked: true })),
  startOptions: (orderId: string) => api<StartOptions>(`/admin/orders/${orderId}/start`),
  start: (orderId: string, body: { due_at: string; worker_id: string | null; estimated_pay: string; pay_currency: string; override_reason?:string }) =>
    api<{ task_id: string }>(`/admin/orders/${orderId}/start`, json("POST", body)),
};
