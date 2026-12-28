import type { BadgeTone } from "@/components/ui/primitives";

/** Order states in workflow order, with the wording clients see and the wording staff see. */
export const ORDER_STATUS: Record<string, { staff: string; client: string; tone: BadgeTone; step: number }> = {
  order_received: { staff: "Order received", client: "Awaiting files or payment", tone: "warning", step: 0 },
  intake_review: { staff: "Intake review", client: "Awaiting files or payment", tone: "warning", step: 0 },
  eligibility_check: { staff: "Ready to assign", client: "In production", tone: "info", step: 1 },
  assigned: { staff: "Assigned", client: "In production", tone: "info", step: 1 },
  draft_in_progress: { staff: "Transcribing", client: "In production", tone: "info", step: 1 },
  verification: { staff: "Verification", client: "Quality review", tone: "info", step: 2 },
  independent_qa: { staff: "Independent QA", client: "Quality review", tone: "info", step: 2 },
  rework_required: { staff: "Rework required", client: "Quality review", tone: "error", step: 2 },
  approved_for_delivery: { staff: "Approved for delivery", client: "Preparing delivery", tone: "info", step: 2 },
  delivered: { staff: "Delivered", client: "Delivered", tone: "success", step: 3 },
  settlement_eligible: { staff: "Settlement eligible", client: "Delivered", tone: "success", step: 3 },
};

/** The stages clients and admins see, in order. The server decides which one an order is at. */
export const STAGES: { key: string; label: string; tone: BadgeTone }[] = [
  { key: "pending", label: "Pending", tone: "warning" },
  { key: "review", label: "Review", tone: "info" },
  { key: "accepted", label: "Accepted", tone: "info" },
  { key: "in_progress", label: "In progress", tone: "info" },
  { key: "qa", label: "QA", tone: "info" },
  { key: "completed", label: "Completed", tone: "success" },
  { key: "awaiting_payment", label: "Awaiting payment", tone: "warning" },
  { key: "finalised", label: "Finalised", tone: "success" },
];
export const stageInfo = (key: string) => STAGES.find((s) => s.key === key) ?? STAGES[0];

export const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  paid: "Paid",
  deposit_paid: "50% paid",
  secured: "50% paid, rest held on card",
  processing: "Processing",
  refunded: "Refunded",
};

/** "texas_ufm" → "Texas ufm"; used for values that have no label of their own. */
export function words(value: string): string {
  const text = value.replaceAll("_", " ").replaceAll(".", " · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const FORMAT_LABEL: Record<string, string> = {
  texas_ufm: "Texas UFM",
  federal: "Federal",
  plain_verbatim: "Plain verbatim",
};

/** An amount left out by the server (a role that does not show prices) reads as a dash. */
export function money(amount: string | number | null, currency = "USD"): string {
  if (amount === null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(amount));
}

export const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
export const dateOnly = (value: string) => new Date(value).toLocaleDateString("en-US", { dateStyle: "medium" });
