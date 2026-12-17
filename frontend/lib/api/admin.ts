import { api } from "@/lib/api/client";

/** Admin projections returned by the operations API. Values and decisions remain server-owned. */
export type AdminOrder = {
  order_id: string;
  matter_name: string;
  service_label: string;
  status: string;
  status_label: string;
  due_at: string | null;
  assigned_worker_id: string | null;
  assigned_worker_name: string | null;
};

export type AdminWorkerOption = {
  worker_id: string;
  display_name: string;
  csr_verified: boolean;
  eligible: boolean;
  eligibility_reason: string | null;
};

export type AdminQueue<T> = { items: T[] };

export type AdminDashboardOverview = {
  active_orders: number;
  due_within_24h: number;
  at_risk_orders: number;
  available_workers: number;
  csr_qualified_workers: number;
  monthly_revenue_minor: number;
  currency: string;
  workflow: { label: string; count: number }[];
  exceptions: { exception_id: string; category: string; title: string; summary: string; severity: "critical" | "warning" | "info"; order_id?: string | null }[];
};

export function getAdminDashboardOverview() {
  return api<AdminDashboardOverview>("/admin/operations/overview");
}

export function getAdminOrders() {
  return api<AdminQueue<AdminOrder>>("/admin/orders");
}

export function getAdminAssignmentOptions(orderId: string) {
  return api<AdminQueue<AdminWorkerOption>>(`/admin/orders/${encodeURIComponent(orderId)}/assignment-options`);
}

export function assignAdminOrder(orderId: string, workerId: string, reason: string) {
  return api<{ assigned: true }>(`/admin/orders/${encodeURIComponent(orderId)}/assignment`, {
    method: "POST",
    body: JSON.stringify({ worker_id: workerId, reason }),
  });
}

export function updateAdminOrderSla(orderId: string, dueAt: string, reason: string) {
  return api<{ updated: true }>(`/admin/orders/${encodeURIComponent(orderId)}/sla`, {
    method: "PATCH",
    body: JSON.stringify({ due_at: dueAt, reason }),
  });
}

export type AdminWorkerVerification = {
  worker_id: string;
  display_name: string;
  email: string;
  credential_label: string;
  credential_reference: string;
  expires_at: string | null;
  status: string;
};

export function getAdminWorkerVerifications() {
  return api<AdminQueue<AdminWorkerVerification>>("/admin/workers/verifications?status=pending");
}

export function decideAdminWorkerVerification(workerId: string, credentialReference: string, decision: "verified" | "rejected", reason: string) {
  return api<{ status: string }>(`/admin/workers/${encodeURIComponent(workerId)}/credentials/${encodeURIComponent(credentialReference)}/verification`, {
    method: "PATCH",
    body: JSON.stringify({ decision, reason }),
  });
}

export type AdminRedaction = {
  redaction_id: string;
  order_id: string;
  matter_name: string;
  tag_type: string;
  excerpt: string;
  requested_decision: string;
  status: string;
};

export function getAdminRedactions() {
  return api<AdminQueue<AdminRedaction>>("/admin/redactions?status=pending");
}

export function decideAdminRedaction(redactionId: string, decision: "approved" | "rejected", reason: string) {
  return api<{ status: string }>(`/admin/redactions/${encodeURIComponent(redactionId)}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision, reason }),
  });
}

export type AdminPricingEntry = {
  entry_id: string;
  source: "payment_tier" | "rate_table_entry";
  label: string;
  value: number;
  value_kind: "amount_minor" | "multiplier";
  currency: string | null;
  active: boolean;
};

export function getAdminPricingEntries() {
  return api<AdminQueue<AdminPricingEntry>>("/admin/pricing");
}

export function updateAdminPricingEntry(entry: AdminPricingEntry, value: number, active: boolean, reason: string) {
  return api<{ updated: true }>(`/admin/pricing/${entry.source}/${encodeURIComponent(entry.entry_id)}`, {
    method: "PATCH",
    body: JSON.stringify({ value, active, reason }),
  });
}

export type AdminPayrollRecord = {
  payroll_record_id: string;
  worker_id: string;
  worker_name: string;
  period_label: string;
  amount_minor: number;
  currency: string;
  status: string;
};

export function getAdminPayrollRecords() {
  return api<AdminQueue<AdminPayrollRecord>>("/admin/payroll?status=review");
}

export function adjustAdminPayroll(recordId: string, adjustmentMinor: number, reason: string) {
  return api<{ updated: true; amount_minor: number }>(`/admin/payroll/${encodeURIComponent(recordId)}/adjustments`, {
    method: "POST",
    body: JSON.stringify({ adjustment_minor: adjustmentMinor, reason }),
  });
}

export async function exportAdminAudit(from: string, to: string) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  const params = new URLSearchParams({ from, to, format: "csv" });
  const response = await fetch(`${apiUrl}/api/v1/admin/audit/export?${params}`, { credentials: "include" });
  if (!response.ok) throw new Error(response.status === 404 ? "The audit export API is not connected yet." : "The audit export could not be created.");
  return response.blob();
}

export type AdminQaAnalytics = {
  window_label: string;
  reviewed_jobs: number;
  average_score: number | null;
  first_pass_rate: number | null;
  open_critical_issues: number;
  error_categories: { category: string; count: number }[];
  workers: { worker_id: string; display_name: string; quality_index: number | null; reviewed_jobs: number; csr_verified: boolean }[];
};
export function getAdminQaAnalytics() { return api<AdminQaAnalytics>("/admin/qa/analytics?window=30d"); }

export type AdminPaymentRecord = {
  payment_id: string;
  order_id: string;
  matter_name: string;
  client_name: string;
  phase: string;
  amount_minor: number;
  paid_minor: number;
  balance_minor: number;
  currency: string;
  status: string;
  invoice_id: string | null;
  invoice_downloadable: boolean;
};
export function getAdminPayments() { return api<AdminQueue<AdminPaymentRecord>>("/admin/payments?status=attention"); }

export type AdminRuleVersion = {
  transcript_type: string;
  active_version: number;
  updated_at: string;
  rules: Record<string, unknown>;
};
export function getAdminRuleVersions() { return api<AdminQueue<AdminRuleVersion>>("/admin/rules"); }
export function createAdminRuleVersion(transcriptType: string, baseVersion: number, rules: Record<string, unknown>, reason: string) {
  return api<{ version: number }>(`/admin/rules/${encodeURIComponent(transcriptType)}/versions`, {
    method: "POST", body: JSON.stringify({ base_version: baseVersion, rules, reason }),
  });
}

export type AdminNotificationTemplate = {
  template_id: string;
  event: string;
  subject: string;
  body_text: string;
  enabled: boolean;
  version: number;
};
export function getAdminNotificationTemplates() { return api<AdminQueue<AdminNotificationTemplate>>("/admin/notifications/templates"); }
export function updateAdminNotificationTemplate(template: AdminNotificationTemplate, subject: string, bodyText: string, enabled: boolean, reason: string) {
  return api<{ version: number }>(`/admin/notifications/templates/${encodeURIComponent(template.template_id)}`, {
    method: "PATCH", body: JSON.stringify({ subject, body_text: bodyText, enabled, base_version: template.version, reason }),
  });
}

export type AdminAuditEvent = {
  event_id: string;
  occurred_at: string;
  actor: string;
  event_type: string;
  target_reference: string;
  summary: string;
};
export function getAdminAuditEvents(from: string, to: string, actor: string, eventType: string) {
  const params = new URLSearchParams({ from, to });
  if (actor.trim()) params.set("actor", actor.trim());
  if (eventType.trim()) params.set("event_type", eventType.trim());
  return api<AdminQueue<AdminAuditEvent>>(`/admin/audit?${params.toString()}`);
}
