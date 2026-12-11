import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";
import { clientInvoices } from "@/lib/mock/client";
import { InvoiceDownloadButton } from "@/features/client/order-actions";

export const metadata: Metadata = { title: "Invoices & Payments" };

export default function ClientInvoicesPage() {
  return <>
    <PageHeader eyebrow="Client Dashboard" title="Invoices & payments" description="A clear record of invoice amounts and payment status for your orders." />
    <div className="mb-5 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm text-navy-soft"><strong className="text-navy">Sample data:</strong> invoice and payment records are placeholders until the payment API is connected.</div>
    <Card>
      <h2 className="mb-5 font-display text-xl font-bold text-navy">Payment history</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="text-xs font-bold uppercase tracking-wide text-muted"><tr className="border-b border-line"><th className="px-3 py-3">Invoice</th><th className="px-3 py-3">Matter</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Amount</th><th className="px-3 py-3 text-right">File</th></tr></thead><tbody>{clientInvoices.map((invoice) => <tr key={invoice.id} className="border-b border-line last:border-0"><td className="px-3 py-4"><span className="font-semibold text-navy">{invoice.id}</span><span className="mt-1 block text-xs text-muted">Order <Link href={`/client/orders/${invoice.orderId}`} className="text-terracotta hover:underline">{invoice.orderId}</Link></span></td><td className="px-3 py-4 text-navy-soft">{invoice.matter}</td><td className="px-3 py-4 text-navy-soft">{invoice.date}</td><td className="px-3 py-4"><Badge tone="success">{invoice.status}</Badge></td><td className="px-3 py-4 text-right font-semibold tabular-nums text-navy">{invoice.amount}</td><td className="px-3 py-4 text-right"><InvoiceDownloadButton invoiceId={invoice.id} /></td></tr>)}</tbody></table></div>
    </Card>
    <div className="mt-5 flex gap-3 rounded-card border border-line bg-white p-5"><span className="grid size-10 shrink-0 place-items-center rounded-tile bg-cream text-navy"><FileText className="size-5" /></span><p className="text-sm leading-6 text-muted">For standard orders, payment is confirmed by the payment provider and backend before work is assigned. The invoice and status shown here are demo data only.</p></div>
  </>;
}
