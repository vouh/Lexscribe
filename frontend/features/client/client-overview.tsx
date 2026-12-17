"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, FilePlus2, FileText, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { getClientOrders, type ClientOrderSummary } from "@/lib/api/client";
import { clientLoadError, formatDate, statusTone } from "@/features/client/orders-table";
import { useClientRefresh } from "@/features/client/use-client-refresh";

export function ClientOverview() {
  const [orders, setOrders] = useState<ClientOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try { setOrders((await getClientOrders()).items); }
    catch (cause) { setError(clientLoadError(cause)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useClientRefresh(() => load(true));

  const active = orders.filter((order) => !["complete", "delivered", "cancelled"].includes(order.status.toLowerCase()));
  const nextDue = active.map((order) => order.due_at).filter((date): date is string => Boolean(date)).sort()[0] ?? null;

  return <>
    <PageHeader eyebrow="Client Dashboard" title="Your workspace" description="Review order status, deadlines, and the next action for your matters." action={<Link href="/client/new-order" className="inline-flex items-center gap-2 rounded-btn bg-amber px-4 py-3 text-sm font-bold text-navy hover:bg-amber-hover"><FilePlus2 className="size-4" /> Start an order</Link>} />
    <div className="grid gap-4 sm:grid-cols-3"><Metric icon={FileText} label="Open orders" value={loading ? "—" : String(active.length)} note="From your order service" /><Metric icon={Clock3} label="Next due date" value={loading ? "—" : formatDate(nextDue)} note="Among open orders" /><Metric icon={ShieldCheck} label="Secure workflow" value="Enabled" note="Uploads and downloads use service authorization" /></div>
    <Card className="mt-6"><CardTitle action={<div className="flex items-center gap-3"><button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh recent orders" className="grid size-9 place-items-center rounded-btn border border-line text-navy hover:bg-bg disabled:opacity-50"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button><Link href="/client/orders" className="inline-flex items-center gap-1 text-sm font-bold text-violet hover:underline">All orders <ArrowRight className="size-4" /></Link></div>}>Recent orders</CardTitle>
      {error && <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm text-warning-ink">{error}</p>}
      {loading ? <p className="flex items-center gap-2 py-8 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading your orders…</p> : orders.length === 0 && !error ? <div className="py-8 text-center"><p className="text-sm text-muted">No orders are available yet.</p><Link href="/client/new-order" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline">Start your first order <ArrowRight className="size-4" /></Link></div> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter</th><th className="px-3 py-3">Format</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Due</th><th className="px-3 py-3" /></tr></thead><tbody>{orders.slice(0, 5).map((order) => <tr key={order.order_id} className="border-b border-line last:border-0 hover:bg-bg/60"><td className="px-3 py-4"><Link href={`/client/orders/${encodeURIComponent(order.order_id)}`} className="font-bold text-navy hover:text-violet">{order.matter_name}</Link><span className="mt-1 block text-xs text-muted">{order.order_id}</span></td><td className="px-3 py-4 text-navy-soft">{order.transcript_type}</td><td className="px-3 py-4"><Badge tone={statusTone(order.status)}>{order.status_label}</Badge></td><td className="px-3 py-4 text-navy-soft">{formatDate(order.due_at)}</td><td className="px-3 py-4 text-right"><Link aria-label={`View ${order.matter_name}`} href={`/client/orders/${encodeURIComponent(order.order_id)}`} className="inline-grid size-8 place-items-center rounded-btn text-muted hover:bg-cream hover:text-navy"><ArrowRight className="size-4" /></Link></td></tr>)}</tbody></table></div>}
    </Card>
    <div className="mt-6 grid gap-4 lg:grid-cols-2"><Link href="/client/new-order" className="group flex items-center gap-4 rounded-card border border-line bg-white p-5 transition-colors hover:border-violet/50"><span className="grid size-12 place-items-center rounded-tile bg-bg text-violet"><FilePlus2 className="size-6" /></span><span className="flex-1"><span className="block font-bold text-navy">Start a new transcript order</span><span className="mt-1 block text-sm text-muted">Configure your matter and delivery requirements.</span></span><ArrowRight className="size-5 text-muted" /></Link><Link href="/client/invoices" className="group flex items-center gap-4 rounded-card border border-line bg-white p-5 transition-colors hover:border-violet/50"><span className="grid size-12 place-items-center rounded-tile bg-bg text-violet"><FileText className="size-6" /></span><span className="flex-1"><span className="block font-bold text-navy">View invoices</span><span className="mt-1 block text-sm text-muted">Review payment history and invoice records.</span></span><ArrowRight className="size-5 text-muted" /></Link></div>
  </>;
}

function Metric({ icon: Icon, label, value, note }: { icon: typeof FileText; label: string; value: string; note: string }) {
  return <Card className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-tile bg-bg text-violet"><Icon className="size-5" /></span><div><p className="text-sm font-semibold text-muted">{label}</p><p className="mt-0.5 font-display text-2xl font-bold text-navy">{value}</p><p className="mt-1 text-xs text-muted">{note}</p></div></Card>;
}
