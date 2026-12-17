"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AudioLines, CircleDollarSign, Clock3, LoaderCircle, Users } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { type AdminDashboardOverview, getAdminDashboardOverview } from "@/lib/api/admin";
import { ApiError } from "@/lib/api/client";

export function AdminOperationsOverview() {
  const [data, setData] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await getAdminDashboardOverview()); }
    catch (cause) { setData(null); setError(cause instanceof ApiError && cause.status === 404 ? "The admin operations API is not connected yet. Dashboard totals and exceptions are unavailable." : "Live operations metrics could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    getAdminDashboardOverview().then((result) => { if (active) setData(result); })
      .catch((cause) => { if (active) { setData(null); setError(cause instanceof ApiError && cause.status === 404 ? "The admin operations API is not connected yet. Dashboard totals and exceptions are unavailable." : "Live operations metrics could not be loaded."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="grid min-h-32 place-items-center rounded-card border border-line bg-white text-sm text-muted"><span className="inline-flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" />Loading live operations…</span></div>;
  if (error || !data) return <div className="rounded-xl border border-warning/30 bg-warning-tint px-4 py-3 text-sm leading-6 text-warning-ink"><div className="flex items-start justify-between gap-3"><p>{error || "Operations data is not available."}</p><button onClick={() => void load()} className="shrink-0 font-semibold underline">Retry</button></div></div>;

  const workflowMax = Math.max(1, ...data.workflow.map((item) => item.count));
  return <>
    <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
      <Metric icon={AudioLines} label="Active orders" value={String(data.active_orders)} note="Current workflow total" />
      <Metric icon={Clock3} label="Due within 24 hours" value={String(data.due_within_24h)} note={`${data.at_risk_orders} flagged at risk`} alert={data.at_risk_orders > 0} />
      <Metric icon={Users} label="Available workers" value={String(data.available_workers)} note={`${data.csr_qualified_workers} CSR-qualified`} />
      <Metric icon={CircleDollarSign} label="Revenue this month" value={formatMoney(data.monthly_revenue_minor, data.currency)} note="Reported by finance service" />
    </div>
    <div className="mt-6 grid gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card><div className="mb-4 flex items-center justify-between"><h2 className="font-display text-lg font-bold text-navy">Workflow snapshot</h2><button onClick={() => void load()} className="text-xs font-semibold text-[#2563eb] hover:underline">Refresh</button></div><div className="space-y-4">{data.workflow.map((item) => <div key={item.label}><div className="mb-1.5 flex justify-between text-sm"><span className="text-navy-soft">{item.label}</span><strong className="text-navy">{item.count}</strong></div><div className="h-2 rounded-full bg-bg"><div className="h-full rounded-full bg-info" style={{ width: `${(item.count / workflowMax) * 100}%` }} /></div></div>)}{data.workflow.length === 0 && <p className="text-sm text-muted">No workflow counts returned.</p>}</div></Card>
      <Card><h2 className="mb-4 font-display text-lg font-bold text-navy">Needs attention</h2>{data.exceptions.length === 0 ? <p className="text-sm text-muted">No open exceptions.</p> : <ul className="space-y-4">{data.exceptions.map((item) => <li key={item.exception_id} className="flex gap-3"><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${item.severity === "critical" ? "bg-error-tint text-error" : item.severity === "warning" ? "bg-warning-tint text-warning-ink" : "bg-info-tint text-info"}`}><Activity className="size-4" /></span><div><p className="text-sm font-bold text-navy">{item.title}</p><p className="mt-1 text-xs leading-5 text-muted">{item.summary}</p><p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{item.category}{item.order_id ? ` · ${item.order_id}` : ""}</p></div></li>)}</ul>}</Card>
    </div>
  </>;
}

function Metric({ icon: Icon, label, value, note, alert = false }: { icon: typeof AudioLines; label: string; value: string; note: string; alert?: boolean }) {
  return <Card className="flex items-start gap-4"><span className={`grid size-11 shrink-0 place-items-center rounded-xl ${alert ? "bg-warning-tint text-warning-ink" : "bg-cream text-navy"}`}><Icon className="size-5" /></span><div><p className="text-sm font-semibold text-muted">{label}</p><p className="font-display text-3xl font-bold text-navy">{value}</p><p className="mt-1 text-xs text-muted">{note}</p></div></Card>;
}

function formatMoney(amountMinor: number, currency: string) {
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountMinor / 100); }
  catch { return `${currency} ${(amountMinor / 100).toFixed(2)}`; }
}
