"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { downloadDelivery, productionApi, type Delivery, type Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, dateTime, FORMAT_LABEL, money, PAYMENT_LABEL, stageInfo, words } from "@/lib/order-labels";
import { DeliveryFiles } from "@/components/production/delivery-files";
import { TranscriptActions } from "../../_components/deliveries-view";
import { canPay } from "../../_components/client-overview";
import { UploadedFiles } from "@/components/production/file-preview";
import { OrderFiles } from "../../_components/order-files";
import { TrackButton } from "../../_components/order-progress";
import { usePay } from "../../_components/use-pay";
import { lengthLabel } from "@/lib/recording-length";

type Act = (work: () => Promise<unknown>) => Promise<void>;

export default function OrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, error, loading, reload } = useResource(() => productionApi.order(orderId), [orderId]);
  const { pay, paying, failure: payFailure } = usePay();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const act: Act = async (work) => {
    setBusy(true); setFailure(null);
    try { await work(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); reload(); }
  };
  if (loading && !order) return <LoadingCard rows={8} />;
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
    ["Reference", order.reference],
    ["Ordered", dateOnly(order.created_at)],
    ["Format", FORMAT_LABEL[order.transcript_type] ?? words(order.transcript_type)],
    ["Turnaround", words(order.delivery_tier)],
    ["Recordings", recordings.length ? `${recordings.length}${seconds ? ` · ${lengthLabel(seconds)}` : ""}` : order.media.some((file) => file.kind === "source_transcript") ? "Document only" : "None uploaded"],
    ["Price", quote ? `${money(quote.amount, quote.currency)} · ${PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}` : "Quote pending"],
  ];

  return (
    <div className="space-y-6">
      <Link href="/client/orders" className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm transition-colors hover:bg-amber-hover"><ArrowLeft className="size-4" aria-hidden /> Back to orders</Link>
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h2 className="font-display text-xl font-semibold break-words text-navy">{order.matter_name || order.reference}</h2>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <TrackButton order={order} className="px-5 py-3 text-sm" />
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-neutral pt-5 text-sm text-navy sm:grid-cols-3">
          {details.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-semibold break-words">{value}</dd></div>)}
        </dl>
        {owes && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm text-navy">
            <span>{order.stage === "awaiting_payment" ? `Your transcript is complete. Pay ${due} to open and download it.` : `Pay ${due} so we can start your order.${later}`}</span>
            <span className="flex flex-wrap items-center gap-4">
              <Link href={`/client/invoices?order=${order.id}`} className="font-semibold text-violet">View invoice</Link>
              <Button disabled={paying !== null} onClick={() => void pay(order.id)}>{paying ? "Opening payment…" : `Pay ${due}`}</Button>
            </span>
          </div>
        )}
        <InlineError message={payFailure} />
      </Card>
      <OrderFiles order={order} onChanged={reload} />
      <UploadedFiles order={order} />
      <InlineError message={failure} />
      {!!order.deliveries?.length && <Deliveries order={order} busy={busy} act={act} />}
      {!!order.deliveries?.length && <Revisions order={order} busy={busy} act={act} />}
    </div>
  );
}

function Deliveries({ order, busy, act }: { order: Order; busy: boolean; act: Act }) {
  const links = (d: Delivery, volume?: number) =>
    [false, ...(d.redacted ? [true] : [])].flatMap((redacted) => d.formats.map((format) => (
      <button key={`${format}-${redacted}`} type="button" disabled={busy} className="font-semibold text-violet" onClick={() => void act(() => downloadDelivery(order.id, order.reference, d, format, redacted, volume))}>
        {redacted ? "Redacted " : ""}{format.toUpperCase()}
      </button>
    )));
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Your transcript</CardTitle>
        <TranscriptActions orderId={order.id} reference={order.reference} title={order.matter_name || order.reference} latest={order.deliveries![0]} />
      </div>
      <ul className="divide-y divide-line-neutral text-sm text-navy">
        {order.deliveries!.map((d, i) => (
          <li key={d.id} className="py-3 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3"><span><strong>Version {d.version}</strong>{i === 0 && order.deliveries!.length > 1 ? " (latest)" : ""}<span className="block text-xs text-muted">{dateTime(d.created_at)}</span></span><span className="flex flex-wrap gap-4">{links(d)}</span></div>
            {d.attachments.length > 0 && <div className="mt-2"><DeliveryFiles orderId={order.id} deliveryId={d.id} files={d.attachments} /></div>}
            {d.volumes.length > 0 && <ul className="mt-2 space-y-2 border-l-2 border-line pl-4">{d.volumes.map((v) => (
              <li key={v.number} className="flex flex-wrap justify-between gap-3"><span>Volume {v.number} · {v.first_page === v.last_page ? `page ${v.first_page}` : `pages ${v.first_page}–${v.last_page}`}</span><span className="flex flex-wrap gap-4">{links(d, v.number)}</span></li>
            ))}</ul>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Revisions({ order, busy, act }: { order: Order; busy: boolean; act: Act }) {
  const [reason, setReason] = useState("");
  return (
    <Card>
      <CardTitle>Revisions</CardTitle>
      <ul className="space-y-3">{order.revisions?.map((r) => <li key={r.id} className="text-sm text-navy">{r.reason}<span className="block text-xs text-muted">{words(r.status)}{r.decision_notes ? ` · ${r.decision_notes}` : ""}</span></li>)}</ul>
      {["delivered", "settlement_eligible"].includes(order.status) ? (
        <form className="mt-3 space-y-3 text-sm text-navy" onSubmit={(e) => { e.preventDefault(); void act(async () => { await productionApi.revision(order.id, reason); setReason(""); }); }}>
          <label className="block">What should we correct?<textarea required minLength={10} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Include the page and line, or the time in the recording" className={inputClass} /></label>
          <Button disabled={busy}>Request revision</Button>
        </form>
      ) : (order.revisions?.length ? <p className="mt-3 text-sm text-muted">Your revision is in progress.</p> : <p className="text-sm text-muted">You can request a correction once the transcript is released.</p>)}
    </Card>
  );
}
