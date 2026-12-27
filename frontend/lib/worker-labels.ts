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
  termination: "Termination",
  non_court: "Non-court",
};

export const tierLabel: Record<DeliveryTier, string> = {
  standard: "Standard",
  expedited: "Expedited",
  rush: "Rush",
  same_day: "Same-day",
};

/** Submitted Tasks keeps recent QA work; older rows archive to Work History. */
export const SUBMITTED_RECENT_DAYS = 14;

export const statusMeta: Record<AssignmentStatus, { label: string; tone: BadgeTone; color: string }> = {
  offered: { label: "New Offer", tone: "neutral", color: "#F0A401" },
  waiting_approval: { label: "Waiting Approval", tone: "warning", color: "#F0A401" },
  in_progress: { label: "In Progress", tone: "success", color: "#3E9B6E" },
  submitted_qa: { label: "In QA", tone: "info", color: "#5C4FC5" },
  returned: { label: "Returned", tone: "error", color: "#C0392B" },
  completed: { label: "Completed", tone: "success", color: "#0A6E88" },
  declined: { label: "Declined", tone: "neutral", color: "#8A8A8A" },
};

export const outcomeMeta: Record<QaOutcome, { label: string; tone: BadgeTone }> = {
  pass: { label: "Approved", tone: "success" },
  rework_required: { label: "Sent back to fix", tone: "warning" },
  blocked: { label: "Serious error: sent back", tone: "error" },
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
  omission: "Missing words",
  invented_text: "Words that weren't said",
  mishearing: "Misheard words",
  speaker_id: "Wrong speaker",
  terminology: "Names & legal terms",
  timestamp: "Timestamps",
  formatting: "Page layout",
  punctuation: "Punctuation",
  redaction: "Sensitive-data tags",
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

const TASK_TYPES: Record<string, string> = { transcriber: "Transcription", proofreader: "Proofreading", certifier: "Certification" };

/** The kind of work a task is. The API stores the worker role that does it. */
export const taskType = (role?: string | null) => (role ? (TASK_TYPES[role] ?? role) : "—");
