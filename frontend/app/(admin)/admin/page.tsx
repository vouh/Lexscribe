import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowDownToLine, ArrowRight, AudioLines, CircleDollarSign, Clock3, FileCheck2, ShieldAlert, Users } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { clientOrders } from "@/lib/mock/client";
import { AdminOrderBoard } from "@/features/admin/order-board";

export const metadata: Metadata = { title: "Admin Overview" };
export const instant = false;

export default function AdminOverviewPage() {
  return <>
    <PageHeader eyebrow="Admin Dashboard" title="Operations overview" description="A single view of order flow, review work, and operational exceptions." action={<span className="rounded-btn border border-line bg-white px-3 py-2 text-xs font-semibold text-muted">Demo workspace · Dec 11, 2026</span>} />
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm leading-6 text-navy-soft"><Activity className="mt-1 size-4 shrink-0 text-info" /><p><strong className="text-navy">Preview data:</strong> figures and work items are illustrative. Assignment, payment, CSR verification, redaction decisions, and audit events require the operations API.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
      <Metric icon={AudioLines} label="Active orders" value="28" note="Across 5 workflow stages" />
      <Metric icon={Clock3} label="Due in 24 hours" value="6" note="2 need attention" alert />
      <Metric icon={Users} label="Available workers" value="12" note="4 CSR-qualified" />
      <Metric icon={CircleDollarSign} label="Revenue this month" value="$18,420" note="Demo reporting figure" />
    </div>
    <div className="mt-6 grid gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
      <div><AdminOrderBoard /><div className="mt-3 flex justify-end"><button type="button" disabled title="Export is available when connected to the admin API" className="inline-flex items-center gap-2 rounded-btn border border-line bg-white px-3 py-2 text-xs font-bold text-muted disabled:opacity-60"><ArrowDownToLine className="size-4" /> Export queue</button></div></div>
      <div className="space-y-6">
        <Card><CardTitle>Needs attention</CardTitle><ul className="space-y-4">{[
          [ShieldAlert, "Redaction decision", "In re J.D. · client decision pending", "error"],
          [FileCheck2, "CSR approval", "2 credentials nearing expiry", "warning"],
          [Clock3, "Deadline risk", "Anderson v. Westlake · due today", "warning"],
        ].map(([Icon, title, detail, tone]) => { const IconComponent = Icon as typeof ShieldAlert; return <li key={title as string} className="flex gap-3"><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone === "error" ? "bg-error-tint text-error" : "bg-warning-tint text-warning-ink"}`}><IconComponent className="size-4" /></span><div><p className="text-sm font-bold text-navy">{title as string}</p><p className="mt-1 text-xs leading-5 text-muted">{detail as string}</p></div></li>; })}</ul><Link href="#redactions" className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-terracotta">Review exceptions <ArrowRight className="size-4" /></Link></Card>
        <Card><CardTitle>Workflow snapshot</CardTitle><div className="space-y-4">{[["Awaiting assignment", 5, "bg-warning"], ["Transcription", 11, "bg-violet"], ["Quality review", 7, "bg-info"], ["Ready to deliver", 5, "bg-success"]].map(([label, count, color]) => <div key={label as string}><div className="mb-1.5 flex justify-between text-sm"><span className="text-navy-soft">{label as string}</span><strong className="text-navy">{count as number}</strong></div><div className="h-2 rounded-full bg-bg"><div className={`h-full rounded-full ${color}`} style={{ width: `${(Number(count) / 28) * 100}%` }} /></div></div>)}</div></Card>
      </div>
    </div>
    <div className="mt-6 grid gap-6 lg:grid-cols-2"><Card><CardTitle>Recent client orders</CardTitle><div className="divide-y divide-line">{clientOrders.slice(0, 3).map((order) => <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><p className="text-sm font-semibold text-navy">{order.matter}</p><p className="mt-1 text-xs text-muted">{order.id} · {order.created}</p></div><Badge tone={order.status === "Complete" ? "success" : "info"}>{order.status}</Badge></div>)}</div></Card><Card><CardTitle>Operational controls</CardTitle><p className="text-sm leading-6 text-muted">Pricing rules, worker qualification records, payroll, and audit history belong here when connected to the admin service.</p><div className="mt-4 grid grid-cols-2 gap-3">{["Pricing rules", "Worker roster", "Redaction queue", "Audit log"].map((label) => <button key={label} type="button" disabled title="Connect the operations API to enable this area" className="rounded-xl border border-line p-3 text-left text-sm font-semibold text-muted disabled:cursor-not-allowed disabled:opacity-75">{label}<span className="mt-1 block text-xs font-normal">API connection required</span></button>)}</div></Card></div>
  </>;
}

function Metric({ icon: Icon, label, value, note, alert = false }: { icon: typeof AudioLines; label: string; value: string; note: string; alert?: boolean }) {
  return <Card className="flex items-start gap-4"><span className={`grid size-11 shrink-0 place-items-center rounded-xl ${alert ? "bg-warning-tint text-warning-ink" : "bg-cream text-navy"}`}><Icon className="size-5" /></span><div><p className="text-sm font-semibold text-muted">{label}</p><p className="font-display text-3xl font-bold text-navy">{value}</p><p className="mt-1 text-xs text-muted">{note}</p></div></Card>;
}
