import { api } from "@/lib/api/client";

export type WorkerAssignment = {
  assignment_id: string;
  order_id: string;
  matter_name: string;
  service_label: string;
  role: "transcriber" | "proofreader" | "csr" | string;
  audio_duration_seconds: number;
  low_confidence_segments: number;
  contains_sensitive_data: boolean;
  status: "offered" | "accepted" | "in_progress" | "returned" | "complete" | string;
  due_at: string;
};
export function getWorkerAssignments() { return api<{ items: WorkerAssignment[] }>("/worker/assignments"); }
export function acceptWorkerAssignment(id: string) { return api<{ accepted: true }>(`/worker/assignments/${encodeURIComponent(id)}/accept`, { method: "POST", body: JSON.stringify({}) }); }

export type WorkerSegment = { segment_id: string; start_ms: number; end_ms: number; speaker_id: string | null; speaker_label: string; text: string; confidence: number | null; version: number };
export type WorkerSpeaker = { speaker_id: string; label: string };
export type WorkerGlossaryTerm = { term_id: string; term: string; definition: string | null };
export type WorkerWorkspace = {
  assignment: WorkerAssignment;
  job_id: string;
  transcript_type: string;
  verbatim_style: string;
  certified: boolean;
  audio_url: string;
  audio_expires_at: string;
  speakers: WorkerSpeaker[];
  segments: WorkerSegment[];
  glossary: WorkerGlossaryTerm[];
  sensitive_tag_types: string[];
};
export function getWorkerWorkspace(assignmentId: string) { return api<WorkerWorkspace>(`/worker/assignments/${encodeURIComponent(assignmentId)}/workspace`); }
export function saveWorkerSegment(jobId: string, segment: WorkerSegment, text: string) {
  return api<{ segment: WorkerSegment }>(`/worker/jobs/${encodeURIComponent(jobId)}/segments/${encodeURIComponent(segment.segment_id)}`, {
    method: "PATCH", body: JSON.stringify({ text, speaker_id: segment.speaker_id, start_ms: segment.start_ms, end_ms: segment.end_ms, version: segment.version }),
  });
}
export function addWorkerSensitiveTag(jobId: string, segmentId: string, input: { start_offset: number; end_offset: number; tag_type: string }) {
  return api<{ tag_id: string }>(`/worker/jobs/${encodeURIComponent(jobId)}/sensitive-tags`, { method: "POST", body: JSON.stringify({ segment_id: segmentId, ...input }) });
}
export function submitWorkerJobToQa(jobId: string) { return api<{ status: string }>(`/worker/jobs/${encodeURIComponent(jobId)}/submit-qa`, { method: "POST", body: JSON.stringify({}) }); }

export type WorkerQaReview = { review_id: string; order_id: string; matter_name: string; score: number | null; status: string; feedback: string; error_categories: string[]; reviewed_at: string };
export function getWorkerQaReviews() { return api<{ items: WorkerQaReview[] }>("/worker/qa-reviews"); }

export type WorkerEarning = { payroll_record_id: string; order_id: string; period_label: string; amount_minor: number; currency: string; status: string; paid_at: string | null };
export function getWorkerEarnings() { return api<{ items: WorkerEarning[]; total_minor: number; currency: string }>("/worker/earnings"); }

export type WorkerProfile = { display_name: string; email: string; skills: string[]; certifications: { label: string; status: string; expires_at: string | null }[]; csr_eligible: boolean; availability: string };
export function getWorkerProfile() { return api<WorkerProfile>("/worker/profile"); }

export function getWorkerGlossary(assignmentId: string) { return api<{ items: WorkerGlossaryTerm[] }>(`/worker/assignments/${encodeURIComponent(assignmentId)}/glossary`); }
