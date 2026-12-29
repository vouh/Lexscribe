"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { downloadDelivery, productionApi, type Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { usePay } from "../../_components/use-pay";

const linkClass = "inline-flex items-center justify-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-cream";

/** Where Stripe sends the client back. The server asks Stripe whether the payment went through. */
export default function PaymentDonePage() {
  const id = useSearchParams().get("order") ?? "";
  const { data, error, loading, reload } = useResource(() => productionApi.confirmPayment(id), [id]);
  const { pay, paying, failure } = usePay();
  const waiting = data?.status === "processing" && !loading && !error;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(reload, 4000);
    return () => clearTimeout(timer);
  }, [waiting, reload]);

  const paid = data?.status === "paid";
  const { data: order } = useResource<Order | null>(() => (paid ? productionApi.order(id) : Promise.resolve(null)), [id, String(paid)]);
  const [saved, setSaved] = useState(false);
  const file = order?.deliveries?.[0];
  useEffect(() => {
    if (!order || !file) return;
    // Once per version, so refreshing this page doesn't download it again.
    const key = `downloaded:${file.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    downloadDelivery(order.id, order.reference, file, file.formats[0] ?? "pdf").then(() => setSaved(true), () => sessionStorage.removeItem(key));
  }, [order, file]);

  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { status } = data;
  return (
    <Card className="mx-auto max-w-md space-y-4 text-navy" role="status">
      {status === "paid" && <CircleCheck className="size-12 text-success" aria-hidden />}
      <h1 className="font-display text-2xl font-semibold">{status === "paid" ? "Payment received" : status === "processing" ? "Confirming your payment…" : "Payment not completed"}</h1>
      <p className="text-sm text-muted">{status === "paid" ? file ? (saved ? "Your transcript has been downloaded." : "Your transcript is ready.") : "Thank you. Your order is up to date." : status === "processing" ? "This usually takes a few seconds. Please don't pay again." : "No payment went through for this order. You can try again."}</p>
      <InlineError message={failure} />
      <div className="flex flex-wrap gap-3">
        {status === "unpaid" && <Button disabled={paying !== null} onClick={() => void pay(id)}>{paying ? "Opening payment…" : "Try again"}</Button>}
        <Link href={`/client/${file ? "transcripts" : "orders"}/${id}`} className={linkClass}>{file ? "Open transcript" : "View order"}</Link>
        <Link href={`/client/invoices?order=${id}`} className={linkClass}>{status === "paid" ? "View receipt" : "View invoice"}</Link>
      </div>
    </Card>
  );
}
