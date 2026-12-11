import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3, FilePlus2, FileText, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { clientOrders } from "@/lib/mock/client";

export const metadata: Metadata = { title: "Client Overview" };

export default function ClientOverviewPage() {
  const active = clientOrders.filter((order) => order.status !== "Complete");
  return <>
    <PageHeader eyebrow="Client Dashboard" title="Good morning" description="Your orders, updates, and next steps in one place." action={<Link href="/client/new-order" className="inline-flex items-center gap-2 rounded-btn bg-amber px-4 py-3 text-sm font-bold text-navy hover:bg-amber-hover"><FilePlus2 className="size-4" /> Start an order</Link>} />
    <div className="mb-6 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm text-navy-soft"><strong className="text-navy">Preview workspace.</strong> Order and invoice details are sample data until connected to the client API.</div>
    <div className="grid gap-4 sm:grid-cols-3">
      <Metric icon={FileText} label="Open orders" value={String(active.length)} note="Currently in progress" />
      <Metric icon={Clock3} label="Next due date" value="Dec 12" note="2 active matters" />
      <Metric icon={ShieldCheck} label="Secure workflow" value="Active" note="Files are handled per order" />
    </div>
    <Card className="mt-6">
      <CardTitle action={<Link href="/client/orders" className="inline-flex items-center gap-1 text-sm font-bold text-terracotta hover:underline">All orders <ArrowRight className="size-4" /></Link>}>Recent orders</CardTitle>
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Matter</th><th className="px-3 py-3">Format</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Due</th><th className="px-3 py-3" /></tr></thead><tbody>{clientOrders.slice(0, 3).map((order) => <tr key={order.id} className="border-b border-line last:border-0 hover:bg-bg/60"><td className="px-3 py-4"><Link href={`/client/orders/${order.id}`} className="font-bold text-navy hover:text-terracotta">{order.matter}</Link><span className="mt-1 block text-xs text-muted">{order.id}</span></td><td className="px-3 py-4 text-navy-soft">{order.type}</td><td className="px-3 py-4"><Badge tone={order.status === "Complete" ? "success" : order.status === "In quality review" ? "info" : "warning"}>{order.status}</Badge></td><td className="px-3 py-4 text-navy-soft">{order.due}</td><td className="px-3 py-4 text-right"><Link aria-label={`View ${order.matter}`} href={`/client/orders/${order.id}`} className="inline-grid size-8 place-items-center rounded-btn text-muted hover:bg-cream hover:text-navy"><ArrowRight className="size-4" /></Link></td></tr>)}</tbody></table></div>
    </Card>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <Link href="/client/new-order" className="group flex items-center gap-4 rounded-card border border-line bg-white p-5 shadow-card transition-colors hover:border-amber/60"><span className="grid size-12 place-items-center rounded-tile bg-cream text-navy"><FilePlus2 className="size-6" /></span><span className="flex-1"><span className="block font-bold text-navy">Start a new transcript order</span><span className="mt-1 block text-sm text-muted">Configure your matter and delivery requirements.</span></span><ArrowRight className="size-5 text-muted transition-transform group-hover:translate-x-1" /></Link>
      <Link href="/client/invoices" className="group flex items-center gap-4 rounded-card border border-line bg-white p-5 shadow-card transition-colors hover:border-amber/60"><span className="grid size-12 place-items-center rounded-tile bg-info-tint text-info"><FileText className="size-6" /></span><span className="flex-1"><span className="block font-bold text-navy">View invoices</span><span className="mt-1 block text-sm text-muted">Review payment history and invoice records.</span></span><ArrowRight className="size-5 text-muted transition-transform group-hover:translate-x-1" /></Link>
    </div>
  </>;
}

function Metric({ icon: Icon, label, value, note }: { icon: typeof FileText; label: string; value: string; note: string }) {
  return <Card className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-tile bg-cream text-navy"><Icon className="size-5" /></span><div><p className="text-sm font-semibold text-muted">{label}</p><p className="mt-0.5 font-display text-2xl font-bold text-navy">{value}</p><p className="mt-1 text-xs text-muted">{note}</p></div></Card>;
}
