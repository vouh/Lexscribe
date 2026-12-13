/**
 * Admin API client for Dev 2 engines (assessments, leaderboard, command intel).
 */

import { api } from "@/lib/api/client";
import type { LeaderboardRow, WorkHistoryRow } from "@/lib/api/worker-types";

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export type AssessmentSet = {
  id: string;
  title: string;
  category: string;
  description: string;
  instructions: string;
  passing_score_pct: number;
  is_timed: boolean;
  time_limit_minutes: number | null;
  is_active: boolean;
  allow_retakes: boolean;
  max_attempts: number;
  question_count: number;
  result_count: number;
  marks_total: number;
};

export type GradeLedgerRow = {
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

export type CommandIntel = {
  active_roster: number;
  assignments_in_progress: number;
  assignments_in_qa: number;
  assignments_offered: number;
  assignments_completed: number;
  workers_verified: number;
  workers_pending_verification: number;
  avg_quality_index: number | null;
  orders_total: number;
  top_workers: {
    rank: number;
    display_name: string;
    composite: number;
    qa_index: number | null;
    assessment_score: number | null;
  }[];
  alarms: { severity: string; code: string; message: string }[];
};

export const adminApi = {
  assessments: () => api<AssessmentSet[]>("/admin/assessments"),
  createAssessment: (body: Partial<AssessmentSet> & { title: string; category: string }) =>
    api<AssessmentSet>("/admin/assessments", { method: "POST", ...json(body) }),
  updateAssessment: (id: string, body: Record<string, unknown>) =>
    api<AssessmentSet>(`/admin/assessments/${id}`, { method: "PATCH", ...json(body) }),
  scores: () => api<GradeLedgerRow[]>("/admin/assessments/scores"),
  patchScore: (resultId: string, score_pct: number) =>
    api(`/admin/assessments/results/${resultId}/score`, { method: "PATCH", ...json({ score_pct }) }),
  addQuestion: (
    setId: string,
    body: {
      prompt: string;
      options: { key: string; label: string }[];
      correct_option_key: string;
      sort_order?: number;
      marks: number;
    },
  ) => api(`/admin/assessments/${setId}/questions`, { method: "POST", ...json(body) }),
  questions: (setId: string) => api(`/admin/assessments/${setId}/questions`),
  leaderboard: () => api<LeaderboardRow[]>("/admin/leaderboard"),
  commandIntel: () => api<CommandIntel>("/admin/command-intel"),
  workHistory: (limit = 100, offset = 0) =>
    api<WorkHistoryRow[]>(`/admin/work-history?limit=${limit}&offset=${offset}`),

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
