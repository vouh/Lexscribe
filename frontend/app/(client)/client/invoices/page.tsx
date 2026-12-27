"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Receipt } from "lucide-react";
import { Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { DataTable } from "@/components/ui/data-table";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, money, PAYMENT_LABEL, words } from "@/lib/order-labels";

export default function InvoicesPage() {
  const id = useSearchParams().get("order");
  return id ? <Invoice id={id} /> : <Invoices />;
}

function Invoices() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const orders = data.filter((o) => o.quote);
  return (
    <Card>
      <CardTitle>Invoices and receipts</CardTitle>
      {orders.length === 0 ? <EmptyState icon={Receipt} title="No invoices yet" description="An invoice appears here once an order has a quote." /> : (
        <DataTable headers={["Order", "Date", "Amount", "Status", ""]}>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="font-semibold">{o.reference}<span className="block text-xs font-normal text-muted">{o.matter_name}</span></td>
              <td>{dateOnly(o.created_at)}</td><td className="tabular-nums">{money(o.quote!.amount, o.quote!.currency)}</td>
              <td>{PAYMENT_LABEL[o.quote!.payment_status] ?? words(o.quote!.payment_status)}</td>
              <td><Link href={`/client/invoices?order=${o.id}`} className="font-semibold text-violet">{o.quote!.payment_status === "paid" ? "Receipt" : "Invoice"}</Link></td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function Invoice({ id }: { id: string }) {
  const { data, error, loading, reload } = useResource(() => productionApi.invoice(id), [id]);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { quote } = data;
  const items = Array.isArray(quote.breakdown.items) ? (quote.breakdown.items as { label: string; rate: string }[]) : [];
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/client/invoices" className="text-sm font-semibold text-violet print:hidden">Back to invoices</Link>
      <Card>
        <p className="font-display text-lg font-bold text-navy">LexScribe Solutions</p>
        <h1 className="mt-4 font-display text-2xl font-bold text-navy">{data.receipt ? "Payment receipt" : "Invoice"}</h1>
        <dl className="my-5 grid grid-cols-2 gap-4 text-sm text-navy">
          <div><dt className="text-xs text-muted">Order</dt><dd>{data.reference}</dd></div>
          <div><dt className="text-xs text-muted">Billed to</dt><dd>{data.client}</dd></div>
          <div><dt className="text-xs text-muted">Payment terms</dt><dd>{quote.payment_plan === "bespoke" ? "50% deposit, balance on delivery" : "Full prepayment"}</dd></div>
          <div><dt className="text-xs text-muted">Status</dt><dd>{PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}</dd></div>
          {quote.payment_status === "unpaid" && <div><dt className="text-xs text-muted">Valid until</dt><dd>{dateOnly(quote.expires_at)}</dd></div>}
        </dl>
        {items.length > 0 && <ul className="border-t border-line-neutral py-3 text-sm text-navy">{items.map((i) => <li key={i.label} className="flex justify-between py-1"><span>{i.label}</span><span className="tabular-nums">{money(i.rate, quote.currency)} per minute</span></li>)}</ul>}
        <p className="flex justify-between border-t border-line pt-4 font-display text-xl font-bold text-navy"><span>Total</span><span>{money(quote.amount, quote.currency)}</span></p>
      </Card>
      <Button className="print:hidden" onClick={() => window.print()}>Print or save as PDF</Button>
    </div>
  );
}
