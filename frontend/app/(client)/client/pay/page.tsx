"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { money } from "@/lib/order-labels";

/** Stands in for Stripe Checkout while payments are simulated. The server refuses it when they are not. */
export default function TestPaymentPage() {
  const id = useSearchParams().get("order") ?? "";
  const router = useRouter();
  const { data, error, loading, reload } = useResource(() => productionApi.invoice(id), [id]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const next = data.quote.next_payment;
  const invoice = `/client/invoices?order=${id}`;

  async function pay() {
    setBusy(true); setFailure(null);
    try { await productionApi.simulatePayment(id); router.replace(invoice); }
    catch (e) { setFailure(errorMessage(e)); setBusy(false); }
  }
  return (
    <Card className="mx-auto max-w-md space-y-4 text-navy">
      <h1 className="font-display text-xl font-semibold">Test payment</h1>
      <p className="rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm">This is a test. No card is needed and no money is taken.</p>
      <p className="text-sm text-muted">{data.order_name || "Order"}</p>
      {next?.payable ? <p className="font-display text-3xl font-bold tabular-nums">{money(next.amount, data.quote.currency)}</p>
        : <p className="text-sm">There is nothing to pay on this order right now.</p>}
      <InlineError message={failure} />
      <div className="flex flex-wrap items-center gap-4">
        {next?.payable && <Button disabled={busy} onClick={() => void pay()}>{busy ? "Paying…" : "Pay now (test)"}</Button>}
        <Link href={invoice} className="text-sm font-semibold text-violet">Back to invoice</Link>
      </div>
    </Card>
  );
}
