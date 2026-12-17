"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import {
  createAdminRuleVersion,
  getAdminAuditEvents,
  getAdminNotificationTemplates,
  getAdminPayments,
  getAdminQaAnalytics,
  getAdminRuleVersions,
  updateAdminNotificationTemplate,
  type AdminAuditEvent,
  type AdminNotificationTemplate,
  type AdminPaymentRecord,
  type AdminQaAnalytics,
  type AdminRuleVersion,
} from "@/lib/api/admin";
import { ApiError } from "@/lib/api/client";

const input = "h-10 w-full rounded-btn border border-line bg-white px-3 text-sm text-navy";

export function AdminQaAnalyticsPanel() {
  const [data, setData] = useState<AdminQaAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { setData(await getAdminQaAnalytics()); } catch (cause) { setData(null); setError(apiError(cause)); } finally { setLoading(false); } }, []);
  useEffect(() => { let active = true; getAdminQaAnalytics().then((result) => { if (active) setData(result); }).catch((cause) => { if (active) setError(apiError(cause)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error || "QA metrics are unavailable."} retry={() => void load()} />;
  const max = Math.max(1, ...data.error_categories.map((row) => row.count));
  return <section><div className="mb-4 flex items-center justify-between"><p className="text-sm text-muted">QA reporting window: {data.window_label}</p><button type="button" onClick={() => void load()} className="text-xs font-semibold text-[#2563eb] hover:underline">Refresh</button></div><div className="grid gap-3 sm:grid-cols-4">{[["Reviewed jobs", data.reviewed_jobs], ["Average QA score", data.average_score === null ? "—" : `${data.average_score}%`], ["First-pass rate", data.first_pass_rate === null ? "—" : `${data.first_pass_rate}%`], ["Critical issues open", data.open_critical_issues]].map(([label, value]) => <div key={label} className="rounded-xl bg-bg p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 font-display text-2xl font-bold text-navy">{value}</p></div>)}</div><div className="mt-6 grid gap-6 lg:grid-cols-2"><div><h3 className="mb-3 text-sm font-bold text-navy">Error categories</h3>{data.error_categories.length ? <ul className="space-y-3">{data.error_categories.map((row) => <li key={row.category}><div className="mb-1 flex justify-between gap-3 text-xs"><span className="text-navy-soft">{row.category}</span><strong>{row.count}</strong></div><div className="h-2 rounded-full bg-bg"><div className="h-full rounded-full bg-warning" style={{ width: `${(row.count / max) * 100}%` }} /></div></li>)}</ul> : <Empty text="No category counts returned." />}</div><div><h3 className="mb-3 text-sm font-bold text-navy">Worker quality index</h3>{data.workers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="text-xs uppercase text-muted"><tr className="border-b border-line"><th className="py-2">Worker</th><th>Recent score</th><th>Reviewed</th><th>CSR</th></tr></thead><tbody>{data.workers.map((worker) => <tr key={worker.worker_id} className="border-b border-line"><td className="py-3 font-medium text-navy">{worker.display_name}</td><td>{worker.quality_index === null ? "Not scored" : `${worker.quality_index}%`}</td><td>{worker.reviewed_jobs}</td><td>{worker.csr_verified ? "Verified" : "—"}</td></tr>)}</tbody></table></div> : <Empty text="No worker QA data returned." />}</div></div></section>;
}

export function AdminPaymentsPanel() {
  const [items, setItems] = useState<AdminPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => { let active = true; getAdminPayments().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); }).catch((cause) => { if (active) setError(apiError(cause)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  return <section><p className="mb-4 text-sm leading-6 text-muted">Payment and invoice state comes from the finance service. This panel is read-only; payment state must be confirmed from verified provider events.</p>{loading ? <Loading /> : error ? <ErrorState message={error} /> : items.length === 0 ? <Empty text="No payments need attention." /> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="text-xs uppercase text-muted"><tr className="border-b border-line"><th className="py-3">Matter / order</th><th>Client</th><th>Phase</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th><th>Invoice</th></tr></thead><tbody>{items.map((item) => <tr key={item.payment_id} className="border-b border-line"><td className="py-3"><span className="font-semibold text-navy">{item.matter_name}</span><span className="block font-mono text-xs text-muted">{item.order_id}</span></td><td>{item.client_name}</td><td>{item.phase}</td><td>{money(item.amount_minor, item.currency)}</td><td>{money(item.paid_minor, item.currency)}</td><td>{money(item.balance_minor, item.currency)}</td><td><Badge tone={item.status.toLowerCase().includes("fail") || item.status.toLowerCase().includes("past") ? "error" : "warning"}>{item.status}</Badge></td><td>{item.invoice_id ? item.invoice_downloadable ? "Available" : "Not ready" : "Not issued"}</td></tr>)}</tbody></table></div>}</section>;
}

function RuleVersionRow({ item, onSave }: { item: AdminRuleVersion; onSave: (item: AdminRuleVersion, rules: Record<string, unknown>, reason: string) => Promise<void> }) {
  const [json, setJson] = useState(JSON.stringify(item.rules, null, 2));
  const [jsonError, setJsonError] = useState("");
  return <details className="rounded-xl border border-line p-4"><summary className="cursor-pointer"><span className="font-semibold text-navy">{item.transcript_type.replaceAll("_", " ")}</span><span className="ml-2 text-xs text-muted">v{item.active_version} · updated {new Date(item.updated_at).toLocaleString()}</span></summary><form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { const parsed: unknown = JSON.parse(json); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(); setJsonError(""); void onSave(item, parsed as Record<string, unknown>, String(form.get("reason") ?? "").trim()); } catch { setJsonError("Enter a valid JSON object for the new rules version."); } }} className="mt-4 space-y-3"><label className="block text-xs font-semibold text-navy">Rule JSON<textarea value={json} onChange={(event) => setJson(event.target.value)} rows={10} spellCheck={false} className="mt-1 w-full rounded-btn border border-line bg-white p-3 font-mono text-xs text-navy" /></label><input required name="reason" minLength={5} maxLength={500} placeholder="Reason for this new version" className={input} />{jsonError && <p role="alert" className="text-xs text-error">{jsonError}</p>}<button className="rounded-btn bg-navy px-4 py-2 text-sm font-semibold text-white">Publish version</button></form></details>;
}

export function AdminRuleVersionsPanel() {
  const [items, setItems] = useState<AdminRuleVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reload = useCallback(async (showLoading = true) => { if (showLoading) setLoading(true); setError(""); try { const result = await getAdminRuleVersions(); setItems(Array.isArray(result.items) ? result.items : []); } catch (cause) { setError(apiError(cause)); } finally { setLoading(false); } }, []);
  useEffect(() => { let active = true; getAdminRuleVersions().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); }).catch((cause) => { if (active) setError(apiError(cause)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  async function save(item: AdminRuleVersion, rules: Record<string, unknown>, reason: string) { setError(""); setNotice(""); try { const result = await createAdminRuleVersion(item.transcript_type, item.active_version, rules, reason); setNotice(`Published ${item.transcript_type} rules as version ${result.version}.`); await reload(false); } catch (cause) { setError(apiError(cause)); } }
  return <section><p className="mb-4 text-sm leading-6 text-muted">Create an immutable new version. The backend validates rule fields and controls which version applies to new orders; existing orders keep their locked version.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No versioned rule specifications were returned." /> : <div className="space-y-3">{items.map((item) => <RuleVersionRow key={item.transcript_type} item={item} onSave={save} />)}</div>}</section>;
}

function NotificationTemplateRow({ item, onSave }: { item: AdminNotificationTemplate; onSave: (item: AdminNotificationTemplate, subject: string, body: string, enabled: boolean, reason: string) => Promise<void> }) {
  return <form onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void onSave(item, String(form.get("subject") ?? ""), String(form.get("body") ?? ""), form.get("enabled") === "on", String(form.get("reason") ?? "")); }} className="space-y-3 rounded-xl border border-line p-4"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold text-navy">{item.event.replaceAll("_", " ")}</h3><p className="text-xs text-muted">Template v{item.version} · {item.template_id}</p></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={item.enabled} className="size-4 accent-[#2563eb]" />Enabled</label></div><input required name="subject" defaultValue={item.subject} maxLength={200} className={input} aria-label="Email subject" /><textarea required name="body" defaultValue={item.body_text} rows={5} maxLength={10000} className="w-full rounded-btn border border-line bg-white p-3 text-sm" aria-label="Email body" /><input required name="reason" minLength={5} maxLength={500} placeholder="Reason for changing this template" className={input} /><button className="rounded-btn bg-navy px-4 py-2 text-sm font-semibold text-white">Save new version</button></form>;
}

export function AdminNotificationTemplatesPanel() {
  const [items, setItems] = useState<AdminNotificationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reload = useCallback(async () => { setLoading(true); setError(""); try { const result = await getAdminNotificationTemplates(); setItems(Array.isArray(result.items) ? result.items : []); } catch (cause) { setError(apiError(cause)); } finally { setLoading(false); } }, []);
  useEffect(() => { let active = true; getAdminNotificationTemplates().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); }).catch((cause) => { if (active) setError(apiError(cause)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  async function save(item: AdminNotificationTemplate, subject: string, body: string, enabled: boolean, reason: string) { setError(""); setNotice(""); try { const result = await updateAdminNotificationTemplate(item, subject, body, enabled, reason); setNotice(`Saved ${item.event} template version ${result.version}.`); await reload(); } catch (cause) { setError(apiError(cause)); } }
  return <section><p className="mb-4 text-sm leading-6 text-muted">Templates cover verification, quotes, payment, assignment, deadlines, revisions, and delivery. Keep transcript content and original media out of ordinary email.</p><Feedback error={error} notice={notice} />{loading ? <Loading /> : items.length === 0 ? <Empty text="No notification templates were returned." /> : <div className="space-y-4">{items.map((item) => <NotificationTemplateRow key={item.template_id} item={item} onSave={save} />)}</div>}</section>;
}

export function AdminAuditViewerPanel() {
  const [events, setEvents] = useState<AdminAuditEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  async function search(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); const from = String(form.get("from") ?? ""); const to = String(form.get("to") ?? ""); if (!from || !to || from > to) { setError("Choose a valid date range."); return; } setLoading(true); setError(""); try { const result = await getAdminAuditEvents(from, to, String(form.get("actor") ?? ""), String(form.get("event_type") ?? "")); setEvents(result.items ?? []); setSearched(true); } catch (cause) { setError(apiError(cause)); } finally { setLoading(false); } }
  const defaults = dateRange();
  return <section><p className="mb-4 text-sm leading-6 text-muted">Search privileged actions, access events, approvals, edits, and delivery history. The API must redact sensitive fields and restrict results to authorized admins.</p><form onSubmit={search} className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="text-xs font-semibold text-navy">From<input required name="from" type="date" defaultValue={defaults.from} className={`${input} mt-1`} /></label><label className="text-xs font-semibold text-navy">Through<input required name="to" type="date" defaultValue={defaults.to} className={`${input} mt-1`} /></label><label className="text-xs font-semibold text-navy">Actor<input name="actor" maxLength={254} placeholder="Email or user ID" className={`${input} mt-1`} /></label><label className="text-xs font-semibold text-navy">Event type<input name="event_type" maxLength={120} placeholder="e.g. order.assigned" className={`${input} mt-1`} /></label><button className="rounded-btn bg-navy px-4 py-2 text-sm font-semibold text-white sm:col-span-2 xl:col-span-4">Search audit log</button></form><Feedback error={error} />{loading ? <Loading /> : searched && events.length === 0 ? <Empty text="No audit events matched these filters." /> : events.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="text-xs uppercase text-muted"><tr className="border-b border-line"><th className="py-3">Time</th><th>Actor</th><th>Event</th><th>Target</th><th>Summary</th></tr></thead><tbody>{events.map((item) => <tr key={item.event_id} className="border-b border-line"><td className="py-3 whitespace-nowrap">{new Date(item.occurred_at).toLocaleString()}</td><td>{item.actor}</td><td><Badge tone="neutral">{item.event_type}</Badge></td><td className="font-mono text-xs">{item.target_reference}</td><td>{item.summary}</td></tr>)}</tbody></table></div>}</section>;
}

function Feedback({ error, notice }: { error?: string; notice?: string }) { return <>{error && <p role="alert" className="mb-4 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{error}</p>}{notice && <p role="status" className="mb-4 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}</>; }
function Loading() { return <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading from the operations service…</p>; }
function Empty({ text }: { text: string }) { return <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{text}</p>; }
function ErrorState({ message, retry }: { message: string; retry?: () => void }) { return <div role="alert" className="rounded-lg border border-warning/30 bg-warning-tint p-4 text-sm text-warning-ink">{message}{retry && <button type="button" onClick={retry} className="ml-3 font-semibold underline">Retry</button>}</div>; }
function apiError(error: unknown) { return error instanceof ApiError && error.status === 404 ? "This operations API route is not implemented yet." : error instanceof ApiError && error.status === 403 ? "Admin permission is required for this data." : "The operations service is unavailable."; }
function money(amount: number, currency: string) { try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100); } catch { return `${currency} ${(amount / 100).toFixed(2)}`; } }
function dateRange() { const today = new Date(); const from = new Date(today); from.setDate(today.getDate() - 30); return { from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) }; }
