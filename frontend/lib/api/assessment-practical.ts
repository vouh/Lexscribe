import { api } from "./client";
import { uploadMime } from "./production";
import type { GradeLedgerRow } from "./admin";
import type { McqResult, Media } from "./worker-types";

export type AssessmentAudio = Media & { id: string; filename: string; scan_status: string };
export type SubmissionDetail = {
  result: McqResult; worker: string;
  questions: { id: string; prompt: string; answer: string; marks: number; earned_marks: number | null;
    details: { reference_answer?: string; starter_text?: string; task_mode?: string; transcript_type?: string };
    audio: AssessmentAudio | null }[];
};
export const practicalApi = {
  startAudio: (setId: string, file: File) => api<{ id: string; url: string; headers: Record<string, string> }>(`/admin/assessment-practical/${setId}/audio`, {
    method: "POST", body: JSON.stringify({ filename: file.name, size_bytes: file.size, mime_type: uploadMime(file), kind: "recording" }),
  }),
  checkAudio: (setId: string, id: string) => api<AssessmentAudio>(`/admin/assessment-practical/${setId}/audio/${id}/complete`, { method: "POST" }),
  audio: (setId: string, id: string) => api<AssessmentAudio>(`/admin/assessment-practical/${setId}/audio/${id}`),
  scores: () => api<GradeLedgerRow[]>("/admin/assessments/scores"),
  submission: (id: string) => api<SubmissionDetail>(`/admin/assessment-practical/results/${id}`),
  grade: (id: string, marks: Record<string, string>, feedback: string, rubric: Record<string,string> = {}, critical_findings: string[] = []) => api<McqResult>(`/admin/assessment-practical/results/${id}/grade`, {
    method: "POST", body: JSON.stringify({ marks, feedback, rubric, critical_findings, rubric_version: "five-part-v1" }),
  }),
};
