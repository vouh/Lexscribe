import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, Clock3, FileText, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { clientOrders } from "@/lib/mock/client";
import { OrderDownloadButton, RevisionRequest } from "@/features/client/order-actions";

export const metadata: Metadata = { title: "Order Details" };

export default function ClientOrderDetailPage({ params }: PageProps<"/client/orders/[id]">) {
  return <Suspense fallback={<div className="animate-pulse rounded-card border border-line bg-white p-8 text-sm text-muted">Loading order…</div>}><ClientOrderDetailContent params={params} /></Suspense>;
}

async function ClientOrderDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = clientOrders.find((item) => item.id === id);
  if (!order) notFound();
  const tone = order.status === "Complete" ? "success" : order.status === "In quality review" ? "info" : "warning";

  return <>
    <Link href="/client/orders" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-navy"><ArrowLeft className="size-4" /> Back to orders</Link>
    <PageHeader eyebrow={`Order ${order.id}`} title={order.matter} description={`${order.proceeding} · Opened ${order.created}`} action={<Badge tone={tone}>{order.status}</Badge>} />
    <div className="mb-5 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm text-navy-soft"><strong className="text-navy">Preview workspace.</strong> This is a sample order; statuses and payment details are not live.</div>
    <div className="grid gap-6 xl:grid-cols-[1fr_330px]">
      <div className="space-y-6">
        <Card><CardTitle>Order progress</CardTitle><ol className="relative ml-3 border-l border-line pl-7">{order.timeline.map((item) => <li key={item.label} className="relative pb-7 last:pb-0"><span className={`absolute -left-[35px] top-0.5 grid size-4 place-items-center rounded-full border-2 ${item.done ? "border-success bg-success text-white" : item.current ? "border-violet bg-white ring-4 ring-violet/10" : "border-line bg-white"}`}>{item.done && <Check className="size-2.5" />}</span><div className="flex flex-wrap items-center justify-between gap-2"><p className={`text-sm font-bold ${item.current ? "text-violet" : item.done ? "text-navy" : "text-muted"}`}>{item.label}</p><span className="text-xs text-muted">{item.date ?? "Upcoming"}</span></div>{item.current && <p className="mt-1 text-sm text-muted">Your order is moving through this step. We’ll update the timeline when it changes.</p>}</li>)}</ol><div className="mt-6 rounded-xl bg-bg p-4"><div className="flex items-center justify-between text-sm"><span className="font-semibold text-navy">Overall progress</span><span className="font-mono text-xs text-muted">{order.progress}%</span></div><div className="mt-2 h-2 rounded-full bg-line"><div className="h-full rounded-full bg-violet" style={{ width: `${order.progress}%` }} /></div></div></Card>
        <Card><CardTitle>Delivery files</CardTitle>{order.status === "Complete" ? <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-4"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-cream text-navy"><FileText className="size-5" /></span><div><p className="text-sm font-bold text-navy">Final transcript package</p><p className="mt-1 text-xs text-muted">Files are retrieved through a time-limited secure link.</p></div></div><OrderDownloadButton orderId={order.id} /></div> : <div className="flex items-center gap-3 rounded-xl bg-bg p-4"><Clock3 className="size-5 text-violet" /><p className="text-sm text-muted">Final files will appear here after review and delivery.</p></div>}</Card>
        <Card><CardTitle>Questions or revisions</CardTitle><p className="mb-4 text-sm leading-6 text-muted">When your transcript is delivered, you can request a revision or ask the team about this order.</p><RevisionRequest orderId={order.id} /></Card>
      </div>
      <aside className="space-y-6">
        <Card><CardTitle>Order details</CardTitle><dl className="space-y-3 text-sm"><Detail label="Order reference" value={order.id} /><Detail label="Transcript" value={order.type} /><Detail label="Proceeding" value={order.proceeding} /><Detail label="Due date" value={order.due} /><Detail label="Created" value={order.created} /></dl></Card>
        <Card><CardTitle>Payment</CardTitle><div className="flex items-center justify-between"><span className="text-sm text-muted">Order total</span><span className="font-display text-xl font-bold tabular-nums text-navy">{order.amount}</span></div><div className="mt-3 flex items-center justify-between border-t border-line pt-3"><span className="text-sm text-muted">Status</span><Badge tone={order.paid ? "success" : "warning"}>{order.paid ? "Paid" : "Awaiting payment"}</Badge></div><Link href="/client/invoices" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-terracotta hover:underline">View invoices <FileText className="size-4" /></Link></Card>
        <div className="rounded-card bg-navy p-5 text-white"><ShieldCheck className="size-6 text-[#ffd58b]" /><h3 className="mt-3 font-display text-lg font-bold">Confidential handling</h3><p className="mt-2 text-sm leading-6 text-[#e1e1ef]">Access to order files is designed to be controlled and limited to authorized work on the matter.</p></div>
      </aside>
    </div>
  </>;
}

function Detail({ label, value }: { label: string; value: string }) { return <div className="flex items-start justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-semibold text-navy">{value}</dd></div>; }
