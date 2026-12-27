"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Receipt } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { productionApi, type Quote } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, money, PAYMENT_LABEL, words } from "@/lib/order-labels";

/** "Pay $8.75 now, $8.75 when the transcript is ready", from the amounts the server worked out. */
function terms({ next_payment: next, currency }: Quote): string | null {
  if (!next) return null;
  const amount = money(next.amount, currency);
  if (next.stage === "balance") return next.payable ? `Final 50%: ${amount} due now` : `Final 50%: ${amount} due when your transcript is ready`;
  return next.later ? `${amount} now, ${money(next.later, currency)} when your transcript is ready` : `${amount} due now`;
}

export default function InvoicesPage() {
  const id = useSearchParams().get("order");
  return id ? <Invoice id={id} /> : <Invoices />;
}

/** Opens Stripe Checkout for an order's invoice. */
function usePay() {
  const [paying, setPaying] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  async function pay(id: string) {
    setPaying(id); setFailure(null);
    try { window.location.assign((await productionApi.checkout(id)).url); }
    catch (e) { setFailure(errorMessage(e)); setPaying(null); }
  }
  return { pay, paying, failure };
}

function Invoices() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  const { pay, paying, failure } = usePay();
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <InlineError message={failure} />
      <Card>
        {!data.some((o) => o.quote) ? <EmptyState icon={Receipt} title="No invoices yet" description="" /> : (
          <ul className="divide-y divide-line-neutral">
            {data.map((o) => {
              const { quote } = o;
              if (!quote) return null;
              const next = quote.next_payment;
              const name = o.matter_name || o.reference;
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="font-semibold break-words text-navy">{name}</p>
                    <p className="text-xs text-muted">{o.reference} · {dateOnly(o.created_at)}</p>
                    {next && <p className="mt-1 text-xs text-navy-soft">{terms(quote)}</p>}
                  </div>
                  <span className="text-lg font-bold text-navy tabular-nums">{money(quote.amount, quote.currency)}</span>
                  <Badge tone={next ? "warning" : "success"}>{PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}</Badge>
                  <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1 sm:min-w-44 sm:justify-end">
                    <Link href={`/client/invoices?order=${o.id}`} aria-label={`View invoice for ${name}`} className="inline-flex items-center justify-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-cream">{quote.payment_status === "paid" ? "Receipt" : "View"}</Link>
                    {next?.payable && <Button className="px-5 py-2" disabled={paying !== null} aria-label={`Pay invoice for ${name}`} onClick={() => void pay(o.id)}>{paying === o.id ? "Opening…" : `Pay ${money(next.amount, quote.currency)}`}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Invoice({ id }: { id: string }) {
  const { data, error, loading, reload } = useResource(() => productionApi.invoice(id), [id]);
  const { pay, paying, failure } = usePay();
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
          <div><dt className="text-xs text-muted">Payment terms</dt><dd>{quote.payment_plan === "split" ? "50% before we start, 50% when the transcript is ready" : "Paid in full"}</dd></div>
          <div><dt className="text-xs text-muted">Status</dt><dd>{PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}</dd></div>
          {quote.payment_status === "unpaid" && <div><dt className="text-xs text-muted">Valid until</dt><dd>{dateOnly(quote.expires_at)}</dd></div>}
        </dl>
        {items.length > 0 && <ul className="border-t border-line-neutral py-3 text-sm text-navy">{items.map((i) => <li key={i.label} className="flex justify-between py-1"><span>{i.label}</span><span className="tabular-nums">{money(i.rate, quote.currency)} per minute</span></li>)}</ul>}
        <p className="flex justify-between border-t border-line pt-4 font-display text-xl font-bold text-navy"><span>Total</span><span>{money(quote.amount, quote.currency)}</span></p>
        {quote.next_payment && <p className="mt-2 text-sm text-navy">{terms(quote)}</p>}
      </Card>
      <InlineError message={failure} />
      <div className="flex flex-wrap gap-3 print:hidden">
        {quote.next_payment?.payable && <Button disabled={paying !== null} onClick={() => void pay(id)}>{paying ? "Opening payment…" : `Pay ${money(quote.next_payment.amount, quote.currency)}`}</Button>}
        <Button variant="secondary" onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
    </div>
  );
}
