"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import {
  type AdminPayrollRecord,
  type AdminPricingEntry,
  type AdminRedaction,
  type AdminWorkerVerification,
  adjustAdminPayroll,
  decideAdminRedaction,
  decideAdminWorkerVerification,
  exportAdminAudit,
  getAdminPayrollRecords,
  getAdminPricingEntries,
  getAdminRedactions,
  getAdminWorkerVerifications,
  updateAdminPricingEntry,
} from "@/lib/api/admin";
import { ApiError } from "@/lib/api/client";
import {
  AdminAuditViewerPanel,
  AdminNotificationTemplatesPanel,
  AdminPaymentsPanel,
  AdminQaAnalyticsPanel,
  AdminRuleVersionsPanel,
} from "@/features/admin/advanced-ops-panels";

const tabs = ["Worker verification", "Redaction approvals", "QA analytics", "Payments", "Pricing rules", "Rule versions", "Payroll adjustments", "Email templates", "Audit log", "Audit export"] as const;
type Tab = (typeof tabs)[number];

export function AdminOpsControlCenter() {
  const [tab, setTab] = useState<Tab>(tabs[0]);
  return <Card><CardTitle>Operational controls</CardTitle>
    <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Admin operations">{tabs.map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`shrink-0 rounded-pill px-3 py-2 text-xs font-semibold ${tab === item ? "bg-navy text-white" : "border border-line bg-white text-muted"}`}>{item}</button>)}</div>
    {tab === "Worker verification" && <WorkerVerificationQueue />}
    {tab === "Redaction approvals" && <RedactionQueue />}
    {tab === "QA analytics" && <AdminQaAnalyticsPanel />}
    {tab === "Payments" && <AdminPaymentsPanel />}
    {tab === "Pricing rules" && <PricingRules />}
    {tab === "Rule versions" && <AdminRuleVersionsPanel />}
    {tab === "Payroll adjustments" && <PayrollAdjustments />}
    {tab === "Email templates" && <AdminNotificationTemplatesPanel />}
    {tab === "Audit log" && <AdminAuditViewerPanel />}
    {tab === "Audit export" && <AuditExport />}
  </Card>;
}

function WorkerVerificationQueue() {
  const [items, setItems] = useState<AdminWorkerVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await getAdminWorkerVerifications(); setItems(Array.isArray(result.items) ? result.items : []); }
    catch (cause) { setError(opsError(cause)); setItems([]); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    getAdminWorkerVerifications().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) { setError(opsError(cause)); setItems([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function decide(event: FormEvent<HTMLFormElement>, item: AdminWorkerVerification) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") ?? "verified");
    if (decision !== "verified" && decision !== "rejected") return;
    await save(item, decision, String(form.get("reason") ?? "").trim());
  }

  async function save(item: AdminWorkerVerification, decision: "verified" | "rejected", reason: string) {
    if (reason.length < 5) { setError("Enter a review note of at least 5 characters."); return; }
    setBusyId(item.worker_id); setError(""); setNotice("");
    try { await decideAdminWorkerVerification(item.worker_id, item.credential_reference, decision, reason); setNotice(`Credential review saved for ${item.display_name}.`); await load(); }
    catch (cause) { setError(actionError(cause)); }
    finally { setBusyId(""); }
  }

  return <section aria-label="Worker and CSR verification"><p className="mb-4 text-sm leading-6 text-muted">Review credentials against the worker profile. Approval updates the existing verification state; the server enforces expiry and audit requirements.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No credentials are waiting for review." /> : <div className="space-y-3">{items.map((item) => <div key={`${item.worker_id}-${item.credential_reference}`} className="rounded-xl border border-line p-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold text-navy">{item.display_name}</h3><p className="mt-1 text-xs text-muted">{item.email} · {item.credential_label} · Ref {item.credential_reference}</p><p className="mt-1 text-xs text-muted">Expires {item.expires_at ? new Date(item.expires_at).toLocaleDateString() : "date not provided"}</p></div><Badge tone="warning">{item.status}</Badge></div><form onSubmit={(event) => void decide(event, item)} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]"><input required name="reason" minLength={5} maxLength={500} placeholder="Review note, required for audit" className="h-10 rounded-btn border border-line px-3 text-sm" /><button name="decision" value="verified" disabled={busyId === item.worker_id} className="rounded-btn bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Verify</button><button name="decision" value="rejected" disabled={busyId === item.worker_id} className="rounded-btn border border-line px-3 py-2 text-xs font-semibold text-error disabled:opacity-50">Reject</button></form></div>)}</div>}</section>;
}

function RedactionQueue() {
  const [items, setItems] = useState<AdminRedaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const result = await getAdminRedactions(); setItems(Array.isArray(result.items) ? result.items : []); } catch (cause) { setError(opsError(cause)); setItems([]); } finally { setLoading(false); } }, []);
  useEffect(() => {
    let active = true;
    getAdminRedactions().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) { setError(opsError(cause)); setItems([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function decide(event: FormEvent<HTMLFormElement>, item: AdminRedaction) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") ?? "approved");
    if (decision !== "approved" && decision !== "rejected") return;
    setBusyId(item.redaction_id); setError(""); setNotice("");
    try { await decideAdminRedaction(item.redaction_id, decision, String(form.get("reason") ?? "").trim()); setNotice(`Redaction decision saved for ${item.order_id}.`); await load(); }
    catch (cause) { setError(actionError(cause)); }
    finally { setBusyId(""); }
  }

  return <section aria-label="Redaction approvals"><p className="mb-4 text-sm leading-6 text-muted">Review sensitive-tag release decisions before delivery. The backend must enforce independent approval rules and record the approving admin in audit history.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No redaction decisions are waiting for review." /> : <div className="space-y-3">{items.map((item) => <div key={item.redaction_id} className="rounded-xl border border-line p-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold text-navy">{item.matter_name}</h3><p className="mt-1 text-xs text-muted">{item.order_id} · {item.tag_type} · requested: {item.requested_decision}</p><details className="mt-2 text-xs text-muted"><summary className="cursor-pointer font-semibold text-[#2563eb]">Show sensitive review excerpt</summary><p className="mt-2 rounded-lg bg-bg p-3">{item.excerpt || "No excerpt provided"}</p></details></div><Badge tone="warning">{item.status}</Badge></div><form onSubmit={(event) => void decide(event, item)} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]"><input required name="reason" minLength={5} maxLength={500} placeholder="Reason for this decision" className="h-10 rounded-btn border border-line px-3 text-sm" /><button name="decision" value="approved" disabled={busyId === item.redaction_id} className="rounded-btn bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button><button name="decision" value="rejected" disabled={busyId === item.redaction_id} className="rounded-btn border border-line px-3 py-2 text-xs font-semibold text-error disabled:opacity-50">Reject</button></form></div>)}</div>}</section>;
}

function PricingRules() {
  const [items, setItems] = useState<AdminPricingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const result = await getAdminPricingEntries(); setItems(Array.isArray(result.items) ? result.items : []); } catch (cause) { setError(opsError(cause)); setItems([]); } finally { setLoading(false); } }, []);
  useEffect(() => {
    let active = true;
    getAdminPricingEntries().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) { setError(opsError(cause)); setItems([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>, item: AdminPricingEntry) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const value = Number(form.get("value"));
    if (!Number.isFinite(value) || value < 0) { setError("Enter a valid non-negative value."); return; }
    setBusyId(item.entry_id); setError(""); setNotice("");
    try { await updateAdminPricingEntry(item, value, form.get("active") === "on", String(form.get("reason") ?? "").trim()); setNotice(`Pricing entry saved: ${item.label}.`); await load(); }
    catch (cause) { setError(actionError(cause)); }
    finally { setBusyId(""); }
  }

  return <section aria-label="Pricing rules"><p className="mb-4 text-sm leading-6 text-muted">Values are projections of existing payment tiers and rate-table entries. The pricing service validates changes and keeps a version history before new quotes use them.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No pricing entries were returned." /> : <div className="space-y-3">{items.map((item) => <form key={`${item.source}-${item.entry_id}`} onSubmit={(event) => void save(event, item)} className="grid gap-3 rounded-xl border border-line p-4 md:grid-cols-[1fr_170px_110px_1.2fr_auto]"><div><p className="font-semibold text-navy">{item.label}</p><p className="mt-1 text-xs text-muted">{item.source.replaceAll("_", " ")}{item.currency ? ` · ${item.currency}` : ""}</p></div><input required name="value" type="number" min="0" step={item.value_kind === "amount_minor" ? "1" : "0.01"} defaultValue={item.value} aria-label={`${item.label} value`} className="h-10 rounded-btn border border-line px-3 text-sm" /><label className="flex items-center gap-2 text-sm text-navy-soft"><input type="checkbox" name="active" defaultChecked={item.active} className="size-4 accent-[#2563eb]" />Active</label><input required name="reason" minLength={5} maxLength={500} placeholder="Change reason" className="h-10 rounded-btn border border-line px-3 text-sm" /><button disabled={busyId === item.entry_id} className="rounded-btn bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Save</button></form>)}</div>}</section>;
}

function PayrollAdjustments() {
  const [items, setItems] = useState<AdminPayrollRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const result = await getAdminPayrollRecords(); setItems(Array.isArray(result.items) ? result.items : []); } catch (cause) { setError(opsError(cause)); setItems([]); } finally { setLoading(false); } }, []);
  useEffect(() => {
    let active = true;
    getAdminPayrollRecords().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) { setError(opsError(cause)); setItems([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function adjust(event: FormEvent<HTMLFormElement>, item: AdminPayrollRecord) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const delta = Number(form.get("adjustment_minor"));
    if (!Number.isSafeInteger(delta) || delta === 0) { setError("Enter a non-zero whole amount in minor currency units."); return; }
    setBusyId(item.payroll_record_id); setError(""); setNotice("");
    try { await adjustAdminPayroll(item.payroll_record_id, delta, String(form.get("reason") ?? "").trim()); setNotice(`Adjustment saved for ${item.worker_name}.`); await load(); }
    catch (cause) { setError(actionError(cause)); }
    finally { setBusyId(""); }
  }

  return <section aria-label="Payroll adjustments"><p className="mb-4 text-sm leading-6 text-muted">Enter an adjustment in minor currency units (for example, cents). The service validates payroll status, computes the new amount, and audits the reason; this form does not calculate a final payout.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No payroll records need review." /> : <div className="space-y-3">{items.map((item) => <div key={item.payroll_record_id} className="rounded-xl border border-line p-4"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold text-navy">{item.worker_name}</h3><p className="mt-1 text-xs text-muted">{item.period_label} · {item.payroll_record_id}</p></div><p className="text-sm font-semibold text-navy">{formatMoney(item.amount_minor, item.currency)} <span className="text-xs font-normal text-muted">· {item.status}</span></p></div><form onSubmit={(event) => void adjust(event, item)} className="mt-3 grid gap-2 sm:grid-cols-[170px_1fr_auto]"><input required name="adjustment_minor" type="number" step="1" min={-item.amount_minor} placeholder="Adjustment (minor units)" className="h-10 rounded-btn border border-line px-3 text-sm" /><input required name="reason" minLength={5} maxLength={500} placeholder="Reason for adjustment" className="h-10 rounded-btn border border-line px-3 text-sm" /><button disabled={busyId === item.payroll_record_id} className="rounded-btn bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Submit</button></form></div>)}</div>}</section>;
}

function AuditExport() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const from = String(form.get("from") ?? ""); const to = String(form.get("to") ?? "");
    if (!from || !to || from > to) { setError("Choose a valid date range."); return; }
    setBusy(true); setError(""); setNotice("");
    try { const blob = await exportAdminAudit(from, to); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `lexscribe-audit-${from}-${to}.csv`; anchor.click(); URL.revokeObjectURL(url); setNotice("Audit export downloaded."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Audit export failed."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Audit log export"><p className="mb-4 text-sm leading-6 text-muted">Download a CSV export of authorized audit events. The API must apply admin permissions, date limits, and sensitive-field redaction.</p><Feedback error={error} notice={notice} /><form onSubmit={download} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><label className="text-xs font-semibold text-navy">From<input required name="from" type="date" className="mt-1 block h-10 w-full rounded-btn border border-line px-3 text-sm font-normal" /></label><label className="text-xs font-semibold text-navy">Through<input required name="to" type="date" className="mt-1 block h-10 w-full rounded-btn border border-line px-3 text-sm font-normal" /></label><button disabled={busy} className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-btn bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}{busy ? "Preparing…" : "Export CSV"}</button></form></section>;
}

function Feedback({ error, notice }: { error: string; notice: string }) {
  return <>{error && <p role="alert" className="mb-4 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{error}</p>}{notice && <p role="status" className="mb-4 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}</>;
}
function Loading() { return <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading from the operations service…</p>; }
function Empty({ text }: { text: string }) { return <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{text}</p>; }
function opsError(error: unknown) { return error instanceof ApiError && error.status === 404 ? "This operations API route is not implemented yet." : "Could not load the live operations data."; }
function actionError(error: unknown) { if (error instanceof ApiError && error.status === 403) return "Your account is not allowed to make this change."; if (error instanceof ApiError && error.status === 409) return "This record changed since it was opened. Refresh and review it."; if (error instanceof ApiError && error.status === 422) return "The service rejected the submitted values."; return "The change was not saved."; }
function formatMoney(amount: number, currency: string) { try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100); } catch { return `${currency} ${(amount / 100).toFixed(2)}`; } }
