/**
 * Admin API client for Dev 2 engines (assessments, leaderboard, command intel).
 */

import type { Delivery } from "./production";
import { api } from "@/lib/api/client";
import { notifyFinancialChange } from "./financial-changes";
import type { AssignmentRole, AssignmentStatus, LeaderboardRow, Media, OrderSummary, WorkHistoryRow, Workspace } from "@/lib/api/worker-types";

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export type AssessmentSet = {
  assessment_type: "mcq" | "audio" | "written";
  id: string;
  title: string;
  category: string;
  description: string;
  instructions: string;
  passing_score_pct: number;
  is_timed: boolean;
  time_limit_minutes: number | null;
  is_active: boolean;
  is_compulsory: boolean;
  allow_retakes: boolean;
  max_attempts: number;
  question_count: number;
  result_count: number;
  marks_total: number;
};

export const ASSESSMENT_TYPES: Record<string, string> = { preshift: "Pre-shift", onboarding: "Onboarding", training: "Training" };

export const ASSESSMENT_KINDS = { mcq: "Multiple choice", audio: "Audio task", written: "Written answers" };
export type QuestionDetails = { reference_answer: string; audio_id: string | null; task_mode: "transcribe" | "proofread"; transcript_type: "texas_ufm" | "federal" | "plain_verbatim"; starter_text: string };
export type AssessmentQuestion = { id: string; prompt: string; options: { key: string; label: string }[]; correct_option_key: string; marks: number; details?: QuestionDetails };
/** Marks stay text so 33.33 is sent exactly. A new question has no id. */
export type AssessmentQuestionInput = Omit<AssessmentQuestion, "id" | "marks"> & { id: string | null; marks: string };

/** Admin star reviews of one worker, newest first. */
export type WorkerReviews = {
  id: string; name: string; email: string; role: string; average: number | null;
  reviews: { id: string; stars: number; comment: string; by: string; created_at: string }[];
};

export type GradeLedgerRow = {
  status: string;
  kind: string;
  result_id: string;
  source_id: string;
  title: string;
  worker_id: string;
  worker_display_name: string;
  score_pct: number | null;
  passed: boolean | null;
  completed_at: string | null;
};


/** Account managed by a super admin (GET/POST/PATCH /api/v1/admin/users). */
export type ManagedUser = {
  id: string;
  email: string;
  full_name: string;
  username: string;
  role: string;
  skills: string[];
  status: "active" | "pending" | "suspended";
  mfa_enabled: boolean;
  ai_enabled: boolean;
  /** False for staff without an access role: they can sign in but open nothing. */
  has_access?: boolean;
  /** Staff only: the names of their roles, and what those let them do. */
  access_roles?: string[];
  permissions?: string[];
  must_change_password?: boolean;
  created_at: string;
};

export type ManagedUserInput = {
  email: string;
  full_name: string;
  username: string;
  role: string;
  skills?: string[];
  temporary_password?: string;
  send_invite?: boolean;
};

export type ManagedUserCreateResult = ManagedUser & { invite_url?: string | null };

export type AdminTask = {
  id: string;
  role: AssignmentRole;
  status: AssignmentStatus;
  due_at: string;
  order: OrderSummary;
  worker_id: string | null;
  worker_name: string | null;
  worker_email: string | null;
  estimated_pay: number;
  pay_currency: string;
  /** Off: hidden from workers. */
  published: boolean;
  client_id?: string | null;
  company_owned?: boolean;
  client_name?: string | null;
  /** Client-facing stage of the order. */
  stage?: string;
  payment_status?: string | null;
  /** What the client pays for the whole order. Never sent to workers. */
  client_price?: { amount: string; currency: string } | null;
  /** Client price less this task's worker pay, when currencies match. */
  margin?: { amount: string; currency: string; percent: number | null } | null;
  /** Why the task can't be deleted, if it can't. */
  delete_blocker?: string | null;
  /** Finished transcripts, newest first. */
  deliveries?: Delivery[];
  /** Workers waiting for an answer on an open task. */
  claim_count: number;
};

export type TaskPerson = {
  id: string; name: string; email: string; role?: string; quality: number | null; scored_jobs: number; active_tasks: number; claimed_at?: string;
};

export type TaskStatusChoice = "open" | "assigned" | "in_progress" | "submitted_qa" | "returned" | "completed";
/** `blocked`: why the task can't move to that status now. */
export type TaskStatusChoices = {
  current: TaskStatusChoice | "unpublished" | "declined";
  options: { value: TaskStatusChoice; label: string; blocked: string | null }[];
};

export type AdminTaskDetails = {
  task: AdminTask;
  status: TaskStatusChoices;
  media: Media;
  segments: { id: string; start_ms: number; speaker: string | null; text: string }[];
};
/** `blockers`: why this worker can't take the task any more. */
export type TaskClaimant = TaskPerson & { claimed_at: string; blockers: string[] };
export type ClaimedTask = AdminTask & { claims: TaskClaimant[] };
export type TaskPeople = { claims: TaskClaimant[]; workers: (TaskPerson & { blockers: string[] })[] };

export type AssignableRole = "super_admin" | "admin" | "transcriber" | "proofreader" | "client";

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  transcriber: "Transcriber",
  proofreader: "Proofreader",
  certifier: "Certifier",
  client: "Client",
};

export const adminApi = {
  users: () => api<ManagedUser[]>("/admin/users"),
  createUser: (body: ManagedUserInput) =>
    api<ManagedUserCreateResult>("/admin/users", { method: "POST", ...json(body) }),
  updateUser: (id: string, body: { role?: string; skills?: string[]; status?: string; ai_enabled?: boolean }) =>
    api<ManagedUser>(`/admin/users/${id}`, { method: "PATCH", ...json(body) }),
  approveUser: (id: string, role: string) =>
    api<ManagedUser>(`/admin/users/${id}/approve`, { method: "POST", ...json({ role }) }),
  rejectUser: (id: string) => api<{ ok: boolean; deleted: boolean }>(`/admin/users/${id}/reject`, { method: "POST" }),
  aiAccess: () => api<{ enabled: boolean }>("/admin/ai-access"),
  setAiAccess: (enabled: boolean) => api<{ enabled: boolean }>("/admin/ai-access", { method: "PUT", ...json({ enabled }) }),
  clientRate: () => api<{ basis: string; rate_per_audio_minute: string | null; currency: string; configured: boolean }>("/admin/commercial-settings/client-rate"),
  setClientRate: (rate_per_audio_minute: string) =>
    api("/admin/commercial-settings/client-rate", { method: "PUT", ...json({ rate_per_audio_minute }) }),
  resendInvite: (id: string) =>
    api<{ ok: boolean; invite_url: string; sent_to: string }>(`/admin/users/${id}/resend-invite`, {
      method: "POST",
    }),
  assessments: () => api<AssessmentSet[]>("/admin/assessments"),
  createAssessment: (body: Partial<AssessmentSet> & { title: string; category: string }) =>
    api<AssessmentSet>("/admin/assessments", { method: "POST", ...json(body) }),
  updateAssessment: (id: string, body: Record<string, unknown>) =>
    api<AssessmentSet>(`/admin/assessments/${id}`, { method: "PATCH", ...json(body) }),
  /** Settings and the full question list, saved together. */
  saveAssessment: (id: string, body: AssessmentSet & { questions: AssessmentQuestionInput[] }) =>
    api<AssessmentSet>(`/admin/assessments/${id}/builder`, { method: "PUT", ...json(body) }),
  questions: (setId: string) => api<AssessmentQuestion[]>(`/admin/assessments/${setId}/questions`),
  workerReviews: () => api<WorkerReviews[]>("/admin/worker-reviews"),
  reviewWorker: (id: string, stars: number, comment: string) => api(`/admin/workers/${id}/reviews`, { method: "POST", ...json({ stars, comment }) }),
  removeWorkerReview: (id: string) => api(`/admin/worker-reviews/${id}`, { method: "DELETE" }),
  workHistory: (limit: number, offset: number) =>
    api<WorkHistoryRow[]>(`/admin/work-history?limit=${limit}&offset=${offset}`),
  leaderboard: () => api<LeaderboardRow[]>("/admin/leaderboard"),

  taskOrders: () => api<OrderSummary[]>("/admin/tasks/orders"),
  tasks: () => api<AdminTask[]>("/admin/tasks"),
  taskWorkspace: (id: string) => api<Workspace>(`/admin/tasks/${id}/workspace`),
  taskDetails: (id: string) => api<AdminTaskDetails>(`/admin/tasks/${id}/details`),
  taskSummary: (id: string) => api<AdminTask>(`/admin/tasks/${id}/summary`),
  finalizeProofreading: (id: string, approve: boolean, options: { push?: boolean; note?: string } = {}) =>
    api<AdminTask>(`/admin/tasks/${id}/finalize`, { method: "POST", ...json({ approve, ...options }) }),
  createTask: (body: {
    order_id: string;
    role: AssignmentRole;
    due_at: string;
    worker_id: string | null;
    estimated_pay: number;
    pay_currency: string;
  }) => api<AdminTask>("/admin/tasks", { method: "POST", ...json(body) }),
  protectedIdentities: (orderId: string) => api<{ identities: Record<string, string> | null }>(`/admin/tasks/orders/${orderId}/protected-identities`),
  updateTaskOrder: (orderId: string, body: Partial<OrderSummary> & { protected_identities?: Record<string, string> }) =>
    api<OrderSummary>(`/admin/tasks/orders/${orderId}`, { method: "PATCH", ...json(body) }),
  orderGlossary: (orderId: string) =>
    api<{ id: string; term: string; expansion: string | null; category: string | null }[]>(
      `/admin/tasks/orders/${orderId}/glossary`,
    ),
  addOrderGlossary: (
    orderId: string,
    body: { term: string; expansion?: string | null; category?: string | null },
  ) =>
    api<{ id: string; term: string; expansion: string | null; category: string | null }>(
      `/admin/tasks/orders/${orderId}/glossary`,
      { method: "POST", ...json(body) },
    ),
  deleteOrderGlossary: (orderId: string, termId: string) =>
    api<{ ok: boolean }>(`/admin/tasks/orders/${orderId}/glossary/${termId}`, { method: "DELETE" }),
  editTask: async (id: string, body: { due_at?: string; estimated_pay: string; pay_currency: string; order: Partial<OrderSummary> }) => {
    const task = await api<AdminTask>(`/admin/tasks/${id}`, { method: "PATCH", ...json(body) });
    notifyFinancialChange({ taskId: id, orderId: task.order.id });
    return task;
  },
  deleteTasks: (ids: string[]) => api<{ deleted: number }>("/admin/tasks/delete", { method: "POST", ...json({ ids }) }),
  setTaskPublished: (id: string, published: boolean) =>
    api<AdminTask>(`/admin/tasks/${id}/published`, { method: "PUT", ...json({ published }) }),
  taskPeople: (id: string) => api<TaskPeople>(`/admin/tasks/${id}/people`),
  assignTask: (id: string, workerId: string) => api<AdminTask>(`/admin/tasks/${id}/assign`, { method: "POST", ...json({ worker_id: workerId }) }),
  setTaskStatus: (id: string, status: TaskStatusChoice) => api<AdminTask>(`/admin/tasks/${id}/status`, { method: "PUT", ...json({ status }) }),
  openTask: (id: string) => api<AdminTask>(`/admin/tasks/${id}/open`, { method: "POST" }),
  taskClaims: () => api<ClaimedTask[]>("/admin/tasks/claims"),
  claimCount: () => api<{ count: number }>("/admin/tasks/claims/count"),
  approveTaskClaim: (id: string, workerId: string) => api<AdminTask>(`/admin/tasks/${id}/claims/${workerId}/approve`, { method: "POST" }),
  rejectTaskClaim: (id: string, workerId: string) => api<AdminTask>(`/admin/tasks/${id}/claims/${workerId}/reject`, { method: "POST" }),

  paymentTiers: (activeOnly = false) =>
    api<PaymentTier[]>(`/admin/payment-tiers?active_only=${activeOnly}`),
  createPaymentTier: (body: {
    name: string;
    currency: string;
    rate: number;
    unit: string;
    description?: string;
  }) => api<PaymentTier>("/admin/payment-tiers", { method: "POST", ...json(body) }),
  updatePaymentTier: (id: string, body: Record<string, unknown>) =>
    api<PaymentTier>(`/admin/payment-tiers/${id}`, { method: "PATCH", ...json(body) }),
  assignPaymentTier: (id: string, worker_ids: string[]) =>
    api(`/admin/payment-tiers/${id}/assign`, { method: "POST", ...json({ worker_ids }) }),
  unassignPaymentTier: (worker_ids: string[]) =>
    api(`/admin/payment-tiers/unassign`, { method: "POST", ...json({ worker_ids }) }),

  wallets: () => api<AdminWallet[]>("/admin/wallets"),
  walletTransactions: (workerId: string) => api(`/admin/wallets/${workerId}/transactions`),
  walletAdjust: (body: { worker_id: string; amount: number; note?: string }) =>
    api("/admin/wallets/adjustments", { method: "POST", ...json(body) }),
  walletPayout: (body: { worker_id: string; amount: number; note?: string }) =>
    api("/admin/wallets/payouts", { method: "POST", ...json(body) }),
  pushPayable: (worker_ids?: string[]) =>
    api("/admin/wallets/push-payable", { method: "POST", ...json({ worker_ids: worker_ids ?? null }) }),

  resources: () => api<ResourceNote[]>("/admin/resources"),
  createResource: (body: {
    title: string;
    body: string;
    category?: string;
    link_url?: string | null;
    sort_order?: number;
    is_published?: boolean;
  }) => api<ResourceNote>("/admin/resources", { method: "POST", ...json(body) }),
  updateResource: (id: string, body: Record<string, unknown>) =>
    api<ResourceNote>(`/admin/resources/${id}`, { method: "PATCH", ...json(body) }),
  deleteResource: (id: string) => api<{ ok: boolean }>(`/admin/resources/${id}`, { method: "DELETE" }),
};

export type ResourceNote = {
  id: string;
  title: string;
  body: string;
  category: string;
  link_url: string | null;
  sort_order: number;
  is_published: boolean;
  created_at: string;
};

export type PaymentTier = {
  id: string;
  name: string;
  currency: string;
  rate: number;
  unit: string;
  is_active: boolean;
  description: string | null;
  applies_to: string;
};

export type AdminWallet = {
  id: string;
  worker_id: string;
  worker_name: string;
  worker_email: string;
  pay_tier: string;
  balance: number;
  currency: string;
  updated_at: string | null;
};
