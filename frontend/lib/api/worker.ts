/**
 * Worker Dashboard calls to the FastAPI Central Platform Core (/api/v1/worker/*).
 * Uses the shared typed client in lib/api; amounts and scores always come from the backend.
 */

import { api, ApiError } from "@/lib/api/client";
import type {
  AssessmentQuestion,
  Assignment,
  AvailableAssessment,
  Earnings,
  GlossaryTerm,
  LeaderboardRow,
  McqResult,
  Overview,
  Profile,
  ProfileUpdate,
  QaFeedback,
  QaReview,
  QaReviewInput,
  Segment,
  SegmentPatch,
  Speaker,
  SubmitResult,
  TranscriptionModel,
  Wallet,
  WalletTx,
  Workspace,
} from "@/lib/api/worker-types";

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

/** A stretch of the recording that no segment covers. */
export type CoverageGap = { start_ms: number; end_ms: number };

export const workerApi = {
  overview: () => api<Overview>("/worker/overview"),
  tasks: () => api<Assignment[]>("/worker/tasks"),
  task: (id: string) => api<Assignment>(`/worker/tasks/${id}`),
  claimTask: (id: string) => api<Assignment>(`/worker/tasks/${id}/claim`, { method: "POST" }),
  transcriptionModels: (id: string) => api<TranscriptionModel[]>(`/worker/tasks/${id}/transcription-models`),
  transcribeTask: (id: string, model_key: string, overwrite = false) =>
    api<{ model: string; segments: number; assignment: Assignment }>(`/worker/tasks/${id}/transcribe`, {
      method: "POST",
      ...json({ model_key, overwrite }),
    }),
  assignments: () => api<Assignment[]>("/worker/assignments"),
  accept: (id: string) => api<Assignment>(`/worker/assignments/${id}/accept`, { method: "POST" }),
  decline: (id: string, reason: string) =>
    api<Assignment>(`/worker/assignments/${id}/decline`, { method: "POST", ...json({ reason }) }),
  submit: (id: string, verificationDeclared: boolean, includeTimestamps = true, gapsConfirmed = false) =>
    api<SubmitResult>(`/worker/assignments/${id}/submit`, {
      method: "POST",
      ...json({ verification_declared: verificationDeclared, include_timestamps: includeTimestamps, gaps_confirmed: gapsConfirmed }),
    }),

  workspace: (id: string) => api<Workspace>(`/worker/assignments/${id}/workspace`),
  formatLint: (id: string) =>
    api<{
      ok: boolean;
      lines_per_page: number;
      page_count: number;
      line_count: number;
      issues: { code: string; message: string; segment_index: number | null; page: number | null; line: number | null; blocking: boolean }[];
      gaps: CoverageGap[];
    }>(`/worker/assignments/${id}/format-lint`),
  preview: (id: string, includeTimestamps = true) =>
    api<{ html: string; page_count: number; lines_per_page: number; include_timestamps: boolean }>(
      `/worker/assignments/${id}/preview?include_timestamps=${includeTimestamps ? "true" : "false"}`,
    ),
  redactionStatus: (id: string) => api<Record<string, unknown>>(`/worker/assignments/${id}/redaction`),
  requestRedaction: (id: string) =>
    api<Record<string, unknown>>(`/worker/assignments/${id}/redaction/request`, { method: "POST" }),
  decideRedaction: (id: string, body: { approve: boolean; notes: string; include_timestamps?: boolean }) =>
    api<Record<string, unknown>>(`/worker/assignments/${id}/redaction/decide`, { method: "POST", ...json(body) }),
  saveSegment: (id: string, patch: SegmentPatch) =>
    api<Segment>(`/worker/segments/${id}`, { method: "PATCH", ...json(patch) }),
  // POST /delete — some local stacks answer bare DELETE with 405 Method Not Allowed.
  deleteSegment: (id: string) =>
    api<{ deleted: boolean }>(`/worker/segments/${id}/delete`, { method: "POST" }),
  createSegment: (assignmentId: string, body: { start_ms: number; end_ms: number; speaker_id: string | null; text: string; segment_type?: "dialogue" | "action"; capture_boundary?: boolean }) =>
    api<{ segment: Segment; updated: Segment[] }>(`/worker/assignments/${assignmentId}/segments`, { method: "POST", ...json(body) }),
  splitSegment: (id: string, body: { version: number; at_ms: number; text_offset: number }) =>
    api<{ segment: Segment; updated: Segment[] }>(`/worker/segments/${id}/split`, { method: "POST", ...json(body) }),
  addSpeaker: (assignmentId: string, label: string, displayName: string | null) =>
    api<Speaker>(`/worker/assignments/${assignmentId}/speakers`, {
      method: "POST",
      ...json({ label, display_name: displayName }),
    }),
  renameSpeaker: (id: string, displayName: string) =>
    api<Speaker>(`/worker/speakers/${id}`, { method: "PATCH", ...json({ display_name: displayName }) }),
  deleteSpeaker: (id: string) =>
    api<{ deleted: boolean }>(`/worker/speakers/${id}/delete`, { method: "POST" }),
  glossary: (assignmentId: string) => api<GlossaryTerm[]>(`/worker/assignments/${assignmentId}/glossary`),

  qaFeedback: () => api<QaFeedback>("/worker/qa-reviews"),
  submitQaReview: (assignmentId: string, body: QaReviewInput) =>
    api<QaReview>(`/worker/assignments/${assignmentId}/qa-review`, { method: "POST", ...json(body) }),

  earnings: () => api<Earnings>("/worker/earnings"),
  profile: () => api<Profile>("/worker/profile"),
  updateProfile: (body: ProfileUpdate) => api<Profile>("/worker/profile", { method: "PATCH", ...json(body) }),

  assessmentsAvailable: () => api<AvailableAssessment[]>("/worker/assessments/available"),
  assessmentTake: (setId: string) => api<AssessmentQuestion[]>(`/worker/assessments/${setId}/take`),
  assessmentSubmit: (setId: string, answers: Record<string, string>) =>
    api<McqResult>(`/worker/assessments/${setId}/submit`, { method: "POST", ...json({ answers }) }),
  assessmentResultsMine: () => api<McqResult[]>("/worker/assessments/results/mine"),

  leaderboard: () => api<LeaderboardRow[]>("/worker/leaderboard"),
  leaderboardMe: () => api<LeaderboardRow | null>("/worker/leaderboard/me"),


  wallet: () => api<Wallet>("/worker/wallet"),
  walletTransactions: (limit = 200) => api<WalletTx[]>(`/worker/wallet/transactions?limit=${limit}`),

  resources: () =>
    api<
      {
        id: string;
        title: string;
        body: string;
        category: string;
        link_url: string | null;
        sort_order: number;
        is_published: boolean;
      }[]
    >("/worker/resources"),
};

/** Notify mounted worker navigation that assignment statuses may have changed. */
export function notifyAssignmentsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("worker:assignments-updated"));
}

/** Readable message from a failed call. The backend returns {detail, code, reasons?}. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    let detail: string | null = null;
    try {
      const body = JSON.parse(err.message) as { detail?: unknown; reasons?: string[] };
      if (body.reasons?.length) return body.reasons.join(" · ");
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) return "Some fields are invalid. Check your input and try again.";
    } catch {
      /* not JSON */
    }
    if (err.status === 401 && (!detail || detail === "Not signed in")) {
      return "You are not signed in. Sign in to load your work.";
    }
    return detail ?? (err.message || `Request failed (${err.status})`);
  }
  if (err instanceof TypeError) return "Can't reach the LexScribe server. Check your connection and try again.";
  // Errors we raise ourselves already say what to do.
  if (err instanceof Error && err.name === "Error" && err.message) return err.message;
  return "Something went wrong. Try again.";
}

export function errorCode(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  try {
    const body = JSON.parse(err.message) as { code?: unknown };
    return typeof body.code === "string" ? body.code : null;
  } catch {
    return null;
  }
}

export function errorStatus(err: unknown): number | null {
  return err instanceof ApiError ? err.status : null;
}
