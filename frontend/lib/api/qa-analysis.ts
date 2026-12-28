import { api } from "./client";
import type { AssignmentRole, AssignmentStatus, QaOutcome, Workspace } from "./worker-types";

export type QaTask = {
  id: string; order_id: string; reference: string; name: string; worker: string | null;
  role: AssignmentRole; status: AssignmentStatus; submitted_at: string | null;
  flags: number; document_work: boolean; can_finalize: boolean;
  quality: {
    score: number | null; outcome: QaOutcome; current: boolean;
    accuracy: number | null; formatting: number | null; verification: number | null; first_pass: number | null;
    errors: Record<string, number>; critical_errors: number; notes: string | null; reviewed_at: string;
  } | null;
  format_check: { ok: boolean; current: boolean; issues: { code: string; message: string }[] } | null;
};

export const qaAnalysisApi = {
  tasks: () => api<QaTask[]>("/admin/qa-tasks"),
  review: (id: string) => api<{ task: QaTask; workspace: Workspace }>(`/admin/qa-tasks/${id}`),
};
