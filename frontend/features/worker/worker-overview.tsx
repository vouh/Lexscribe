"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, FileAudio, LoaderCircle, ShieldCheck, Wallet } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { AssignmentsTable } from "@/features/worker/assignments-table";
import { acceptWorkerAssignment, getWorkerAssignments, getWorkerEarnings, getWorkerQaReviews, type WorkerAssignment, type WorkerEarning, type WorkerQaReview } from "@/lib/api/worker";
import { ApiError } from "@/lib/api/client";
import { formatDuration } from "@/lib/utils";

export function WorkerOverview() {
  const [assignments, setAssignments] = useState<WorkerAssignment[]>([]);
  const [reviews, setReviews] = useState<WorkerQaReview[]>([]);
  const [earnings, setEarnings] = useState<WorkerEarning[]>([]);
  const [earningsTotal, setEarningsTotal] = useState(0);
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");
    try {
      const [queue, qa, pay] = await Promise.all([getWorkerAssignments(), getWorkerQaReviews(), getWorkerEarnings()]);
      setAssignments(Array.isArray(queue.items) ? queue.items : []);
      setReviews(Array.isArray(qa.items) ? qa.items.slice(0, 3) : []);
      setEarnings(Array.isArray(pay.items) ? pay.items : []);
      setEarningsTotal(pay.total_minor); setCurrency(pay.currency);
    } catch (cause) { setError(cause instanceof ApiError && cause.status === 404 ? "Worker dashboard APIs are not connected yet. Sample metrics are hidden." : "The worker overview could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([getWorkerAssignments(), getWorkerQaReviews(), getWorkerEarnings()]).then(([queue, qa, pay]) => {
      if (!active) return;
      setAssignments(Array.isArray(queue.items) ? queue.items : []);
      setReviews(Array.isArray(qa.items) ? qa.items.slice(0, 3) : []);
      setEarnings(Array.isArray(pay.items) ? pay.items : []);
      setEarningsTotal(pay.total_minor); setCurrency(pay.currency);
    }).catch((cause) => { if (active) setError(cause instanceof ApiError && cause.status === 404 ? "Worker dashboard APIs are not connected yet. Sample metrics are hidden." : "The worker overview could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function accept(assignment: WorkerAssignment) {
    setBusyId(assignment.assignment_id); setError(""); setNotice("");
    try { await acceptWorkerAssignment(assignment.assignment_id); setNotice(`Assignment ${assignment.order_id} accepted.`); await load(false); }
    catch (cause) { setError(cause instanceof ApiError && cause.status === 409 ? "This offer is no longer available. Refresh the queue." : "The assignment could not be accepted."); }
    finally { setBusyId(""); }
  }

  const activeCount = assignments.filter((item) => ["accepted", "in_progress", "returned"].includes(item.status)).length;
  const totalAudio = assignments.reduce((sum, item) => sum + (item.status === "offered" ? 0 : item.audio_duration_seconds), 0);
  return <>
    {error && <p role="alert" className="mb-5 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm text-warning-ink">{error}</p>}{notice && <p role="status" className="mb-5 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}
    {loading ? <div className="grid min-h-32 place-items-center rounded-card border border-line bg-white"><span className="inline-flex items-center gap-2 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading your work…</span></div> : <>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4"><Metric icon={FileAudio} label="Active assignments" value={String(activeCount)} detail={`${assignments.filter((item) => item.status === "offered").length} offers`} /><Metric icon={FileAudio} label="Assigned audio" value={formatDuration(totalAudio)} detail="Across accepted work" /><Metric icon={ShieldCheck} label="Latest QA" value={reviews[0]?.score == null ? "—" : `${reviews[0].score}%`} detail={reviews[0]?.status ?? "No review returned"} /><Metric icon={Wallet} label="Reported earnings" value={formatMoney(earningsTotal, currency)} detail={`${earnings.length} payroll records`} /></div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]"><Card><CardTitle action={<Link href="/worker/queue" className="flex items-center gap-1 text-sm font-semibold text-violet hover:underline">View all <ArrowRight className="size-4" /></Link>}>My Assignments</CardTitle><AssignmentsTable rows={assignments.slice(0, 5)} busyId={busyId} onAccept={(item) => void accept(item)} /></Card><div className="space-y-6"><Card><CardTitle>Latest QA feedback</CardTitle>{reviews.length === 0 ? <p className="text-sm text-muted">No reviews have been returned.</p> : <ul className="space-y-4">{reviews.map((review) => <li key={review.review_id} className="border-b border-line-neutral pb-4 last:border-0 last:pb-0"><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs text-navy">{review.order_id}</span>{review.score !== null && <Badge tone={review.score >= 95 ? "success" : review.score >= 85 ? "warning" : "error"}>{review.score}%</Badge>}</div><p className="mt-1 text-sm text-navy-soft">{review.feedback}</p></li>)}</ul>}</Card><Card><CardTitle>Shortcuts</CardTitle><div className="grid grid-cols-2 gap-3">{[["Job Queue", "/worker/queue"], ["QA Feedback", "/worker/qa-feedback"], ["Earnings", "/worker/earnings"], ["Profile", "/worker/profile"]].map(([label, href]) => <Link key={href} href={href} className="rounded-tile bg-cream px-3 py-4 text-center text-sm font-semibold text-navy hover:bg-cream-2">{label}</Link>)}</div></Card></div></div>
    </>}
  </>;
}

function Metric({ icon: Icon, label, value, detail }: { icon: typeof FileAudio; label: string; value: string; detail: string }) { return <Card className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-navy"><Icon className="size-5" /></span><div><p className="text-sm font-semibold text-muted">{label}</p><p className="font-display text-3xl font-bold text-navy">{value}</p><p className="mt-1 text-xs text-muted">{detail}</p></div></Card>; }
function formatMoney(value: number, currency: string) { try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value / 100); } catch { return `${currency} ${(value / 100).toFixed(2)}`; } }
