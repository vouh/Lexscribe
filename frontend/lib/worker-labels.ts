import type { BadgeTone } from "@/components/ui/primitives";
import type {
  AssignmentStatus,
  CaseType,
  DeliveryTier,
  PayrollStatus,
  QaOutcome,
  TranscriptType,
  VerificationStatus,
} from "@/lib/api/worker-types";

export const transcriptTypeLabel: Record<TranscriptType, string> = {
  texas_ufm: "Texas UFM",
  federal: "Federal",
  plain_verbatim: "Plain Verbatim",
};

export const caseTypeLabel: Record<CaseType, string> = {
  civil: "Civil",
  criminal_appeal: "Criminal Appeal",
  juvenile: "Juvenile",
  parental_rights: "Parental Rights",
  non_court: "Non-court",
};

export const tierLabel: Record<DeliveryTier, string> = {
  standard: "Standard",
  expedited: "Expedited",
  rush: "Rush",
  same_day: "Same-day",
};

export const statusMeta: Record<AssignmentStatus, { label: string; tone: BadgeTone; color: string }> = {
  offered: { label: "New Offer", tone: "neutral", color: "#F0A401" },
  in_progress: { label: "In Progress", tone: "success", color: "#3E9B6E" },
  submitted_qa: { label: "In QA", tone: "info", color: "#5C4FC5" },
  returned: { label: "Returned", tone: "error", color: "#C0392B" },
  completed: { label: "Completed", tone: "success", color: "#0A6E88" },
  declined: { label: "Declined", tone: "neutral", color: "#8A8A8A" },
};

export const outcomeMeta: Record<QaOutcome, { label: string; tone: BadgeTone }> = {
  pass: { label: "Passed", tone: "success" },
  rework_required: { label: "Rework", tone: "warning" },
  blocked: { label: "Blocked", tone: "error" },
};

export const payrollMeta: Record<PayrollStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "neutral" },
  held: { label: "Held (7-day)", tone: "warning" },
  payable: { label: "Payable", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  disputed: { label: "Disputed", tone: "error" },
};

export const verificationMeta: Record<VerificationStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Awaiting verification", tone: "warning" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Rejected", tone: "error" },
};

export const errorCategoryLabel: Record<string, string> = {
  omission: "Omission",
  invented_text: "Invented text",
  mishearing: "Mishearing",
  speaker_id: "Speaker ID",
  terminology: "Terminology",
  timestamp: "Timestamp",
  formatting: "Formatting",
  punctuation: "Punctuation",
  redaction: "Redaction",
};

/** Due dates shown in US Central; stored in UTC. */
export const dueFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Chicago",
});

export const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
