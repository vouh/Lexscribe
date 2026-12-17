"use client";

import { useEffect, useState } from "react";
import { BookOpen, LoaderCircle, UserRound, Wallet } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { getWorkerEarnings, getWorkerGlossary, getWorkerProfile, getWorkerQaReviews, type WorkerEarning, type WorkerGlossaryTerm, type WorkerProfile, type WorkerQaReview } from "@/lib/api/worker";
import { ApiError } from "@/lib/api/client";

export function WorkerQaFeedbackPanel() {
  const [items, setItems] = useState<WorkerQaReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getWorkerQaReviews().then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) setError(loadError(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <Card>{loading ? <Loading /> : error ? <ErrorNotice message={error} /> : items.length === 0 ? <EmptyState icon={BookOpen} title="No QA reviews yet" description="When a proofreader reviews one of your transcripts, the score and error categories appear here." /> : <div className="space-y-4">{items.map((item) => <article key={item.review_id} className="rounded-xl border border-line p-4"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-semibold text-navy">{item.matter_name}</h2><p className="mt-1 text-xs text-muted">{item.order_id} · reviewed {new Date(item.reviewed_at).toLocaleString()}</p></div><Badge tone={item.status.toLowerCase().includes("pass") ? "success" : "warning"}>{item.status}{item.score !== null ? ` · ${item.score}%` : ""}</Badge></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-navy-soft">{item.feedback}</p>{item.error_categories.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{item.error_categories.map((category) => <Badge key={category} tone="neutral">{category}</Badge>)}</div>}</article>)}</div>}</Card>;
}

export function WorkerEarningsPanel() {
  const [items, setItems] = useState<WorkerEarning[]>([]);
  const [total, setTotal] = useState(0);
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getWorkerEarnings().then((result) => { if (active) { setItems(Array.isArray(result.items) ? result.items : []); setTotal(result.total_minor); setCurrency(result.currency); } })
      .catch((cause) => { if (active) setError(loadError(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <Card>{loading ? <Loading /> : error ? <ErrorNotice message={error} /> : items.length === 0 ? <EmptyState icon={Wallet} title="No earnings recorded yet" description="Earnings appear when the payroll service records completed work. Amounts come from the backend, never the browser." /> : <><div className="mb-5 rounded-xl bg-cream p-4"><p className="text-xs font-semibold text-muted">Reported earnings</p><p className="mt-1 font-display text-3xl font-bold text-navy">{money(total, currency)}</p></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="py-3">Order</th><th>Period</th><th>Amount</th><th>Status</th><th>Paid</th></tr></thead><tbody>{items.map((item) => <tr key={item.payroll_record_id} className="border-b border-line last:border-0"><td className="py-3 font-mono text-xs">{item.order_id}</td><td>{item.period_label}</td><td className="font-semibold">{money(item.amount_minor, item.currency)}</td><td><Badge tone={item.status.toLowerCase().includes("paid") ? "success" : "warning"}>{item.status}</Badge></td><td>{item.paid_at ? new Date(item.paid_at).toLocaleDateString() : "—"}</td></tr>)}</tbody></table></div></>}</Card>;
}

export function WorkerProfilePanel() {
  const [profile, setProfile] = useState<WorkerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getWorkerProfile().then((result) => { if (active) setProfile(result); })
      .catch((cause) => { if (active) setError(loadError(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <Card>{loading ? <Loading /> : error ? <ErrorNotice message={error} /> : !profile ? <EmptyState icon={UserRound} title="Profile unavailable" description="The worker profile service returned no profile." /> : <><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-2xl font-bold text-navy">{profile.display_name}</h2><p className="mt-1 text-sm text-muted">{profile.email}</p></div><Badge tone={profile.csr_eligible ? "success" : "warning"}>{profile.csr_eligible ? "CSR eligible" : "CSR not verified"}</Badge></div><div className="mt-6"><h3 className="text-sm font-bold text-navy">Skills</h3><div className="mt-2 flex flex-wrap gap-2">{profile.skills.length ? profile.skills.map((skill) => <Badge key={skill} tone="neutral">{skill}</Badge>) : <p className="text-sm text-muted">No skills listed.</p>}</div></div><div className="mt-6"><h3 className="text-sm font-bold text-navy">Credentials</h3>{profile.certifications.length === 0 ? <p className="mt-2 text-sm text-muted">No credentials returned.</p> : <ul className="mt-2 divide-y divide-line">{profile.certifications.map((cert) => <li key={cert.label} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="font-medium text-navy">{cert.label}</span><span className="text-muted">{cert.status}{cert.expires_at ? ` · expires ${new Date(cert.expires_at).toLocaleDateString()}` : ""}</span></li>)}</ul>}</div><div className="mt-6"><h3 className="text-sm font-bold text-navy">Availability</h3><p className="mt-1 text-sm text-muted">{profile.availability || "Not set"}</p></div><p className="mt-5 text-xs leading-5 text-muted">Credential status is controlled by an administrator. Contact operations to request a correction.</p></>}</Card>;
}

export function WorkerGlossaryPanel({ assignmentId }: { assignmentId: string }) {
  const [items, setItems] = useState<WorkerGlossaryTerm[]>([]);
  const [loading, setLoading] = useState(Boolean(assignmentId));
  const [error, setError] = useState("");
  useEffect(() => {
    if (!assignmentId) return;
    let active = true;
    getWorkerGlossary(assignmentId).then((result) => { if (active) setItems(Array.isArray(result.items) ? result.items : []); })
      .catch((cause) => { if (active) setError(loadError(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [assignmentId]);
  if (!assignmentId) return <Card><EmptyState icon={BookOpen} title="Choose an assignment" description="Open an assignment in the transcript editor to see its approved matter terms." /></Card>;
  return <Card>{loading ? <Loading /> : error ? <ErrorNotice message={error} /> : items.length === 0 ? <EmptyState icon={BookOpen} title="No glossary terms" description="This assignment has no approved glossary entries." /> : <ul className="divide-y divide-line">{items.map((item) => <li key={item.term_id} className="py-4 first:pt-0"><h2 className="font-semibold text-navy">{item.term}</h2>{item.definition && <p className="mt-1 text-sm leading-6 text-muted">{item.definition}</p>}</li>)}</ul>}</Card>;
}

function Loading() { return <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading from the worker service…</p>; }
function ErrorNotice({ message }: { message: string }) { return <p role="alert" className="rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm text-warning-ink">{message}</p>; }
function loadError(cause: unknown) { return cause instanceof ApiError && cause.status === 404 ? "This worker service route is not connected yet." : "The worker service data could not be loaded."; }
function money(value: number, currency: string) { try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value / 100); } catch { return `${currency} ${(value / 100).toFixed(2)}`; } }
