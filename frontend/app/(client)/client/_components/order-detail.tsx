"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { productionApi } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, FORMAT_LABEL, money, PAYMENT_LABEL, stageInfo, words } from "@/lib/order-labels";
import { canPay, isDelivered } from "./client-overview";
import { UploadedFiles } from "@/components/production/file-preview";
import { OrderFiles } from "./order-files";
import { TrackButton } from "./order-progress";
import { TranscriptCard } from "./transcript-files";
import { PageCharges, DeliveryResponse } from "@/components/production/page-charges";
import { TranscriptRevisions } from "./transcript-revisions";
import { usePay } from "./use-pay";
import { lengthLabel } from "@/lib/recording-length";

/** One order. Under Delivered Transcripts it also holds the transcript, its files and revisions, and has nothing to track. */
export function OrderDetail({ orderId, delivered = false }: { orderId: string; delivered?: boolean }) {
  const router = useRouter();
  const { pay, paying, failure } = usePay();
  const { data: order, error, loading, reload } = useResource(() => productionApi.order(orderId), [orderId], 10_000);
  // Older links and messages open the order page. A finished order lives under Delivered Transcripts.
  const moved = !delivered && !!order && isDelivered(order);
  useEffect(() => { if (moved) router.replace(`/client/transcripts/${orderId}`); }, [moved, orderId, router]);
  if ((loading && !order) || moved) return <LoadingCard rows={8} />;
  if (error || !order) return <ErrorCard error={error} onRetry={reload} />;
  const status = stageInfo(order.stage);
  const recordings = order.media.filter((file) => file.kind === "original");
  const seconds = recordings.reduce((sum, file) => sum + (file.duration_seconds ?? 0), 0);
  const quote = order.quote;
  const owes = canPay(order);
  const next = quote?.next_payment;
  const due = quote && next ? money(next.amount, quote.currency) : "";
  const later = quote && next?.later ? ` The other ${money(next.later, quote.currency)} is due when your transcript is ready.` : "";
  const details: [string, string][] = [
    ["Ordered", dateOnly(order.created_at)],
    ["Format", FORMAT_LABEL[order.transcript_type] ?? words(order.transcript_type)],
    ["Turnaround", words(order.delivery_tier)],
    ["Recordings", recordings.length ? `${recordings.length}${seconds ? ` · ${lengthLabel(seconds)}` : ""}` : order.media.some((file) => file.kind === "source_transcript") ? "Document only" : "None uploaded"],
    ["Price", quote ? `${money(quote.amount, quote.currency)} · ${PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}` : "Quote pending"],
  ];

  return (
    <div className="space-y-6">
      <Link href={delivered ? "/client/transcripts" : "/client/orders"} className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm transition-colors hover:bg-amber-hover"><ArrowLeft className="size-4" aria-hidden /> {delivered ? "Back to delivered transcripts" : "Back to orders"}</Link>
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h2 className="font-display text-xl font-semibold break-words text-navy">{order.matter_name || "Order"}</h2>
            <Badge tone={status.tone}>{delivered && owes ? "Pending payment" : status.label}</Badge>
          </div>
          {!delivered && <TrackButton order={order} className="px-5 py-3 text-sm" />}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-neutral pt-5 text-sm text-navy sm:grid-cols-3">
          {details.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold break-words">{value}</dd></div>)}
        </dl>
        {owes && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm text-navy">
            <span>{order.stage === "awaiting_payment" ? order.deliveries?.length ? `Your transcript is open below. ${due} is still due.` : `Your transcript is complete. Pay ${due} to open and download it.` : `Pay ${due} so we can start your order.${later}`}</span>
            <span className="flex flex-wrap items-center gap-4">
              <Link href={`/client/invoices?order=${order.id}`} className="font-semibold text-violet">View invoice</Link>
              {delivered && <Button disabled={paying !== null} onClick={() => void pay(order.id)}>{paying ? "Opening payment…" : "Pay now"}</Button>}
            </span>
          </div>
        )}
        {delivered && !owes && !order.deliveries?.length && <p className="text-sm text-muted">We’ll tell you as soon as your transcript is open.</p>}
        <InlineError message={failure} />
        {quote && !quote.accepted_at && quote.payment_status === "unpaid" && <Link href={`/client/invoices?order=${order.id}`} className="inline-flex text-sm font-semibold text-violet hover:underline">{quote.expired ? "View expired quotation" : "Review quotation"}</Link>}
        {!quote && !delivered && <p className="text-sm text-muted">We’ll review your order and send a quotation. After you accept, pay 50% before work starts and 50% when it is ready.</p>}
      </Card>
      {delivered && !!order.deliveries?.length && <TranscriptCard order={order} />}
      {delivered && !!order.deliveries?.length && <TranscriptRevisions order={order} onSent={reload} />}
      <OrderFiles order={order} onChanged={reload} />
      <UploadedFiles order={order} />
    <PageCharges orderId={orderId} />
      {delivered && order.client_can_open && <DeliveryResponse orderId={orderId} />}
</div>
  );
}
