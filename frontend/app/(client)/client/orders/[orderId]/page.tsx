"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { downloadDelivery, productionApi, type Delivery, type Order, type UploadKind } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { clientStatus, dateTime, FORMAT_LABEL, money, PAYMENT_LABEL, words } from "@/lib/order-labels";
import { formatDuration } from "@/lib/utils";
import { OrderProgress } from "../../_components/order-progress";

const FILE_KIND: Record<string, string> = { original: "Recording", source_transcript: "Source transcript" };
const SCAN = {
  clean: { label: "Checked", tone: "success" },
  pending: { label: "Not checked yet", tone: "warning" },
  infected: { label: "Rejected by security scan", tone: "error" },
} as const;

type Act = (work: () => Promise<unknown>) => Promise<void>;

export default function OrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, error, loading, reload } = useResource(() => productionApi.order(orderId), [orderId]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const act: Act = async (work) => {
    setBusy(true); setFailure(null);
    try { await work(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); reload(); }
  };
  if (loading && !order) return <LoadingCard rows={8} />;
  if (error || !order) return <ErrorCard error={error} onRetry={reload} />;
  const status = clientStatus(order.status);
  const intakeOpen = ["order_received", "intake_review"].includes(order.status);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/client/orders" className="text-sm font-semibold text-violet">Back to orders</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="font-display text-2xl font-bold break-words text-navy">{order.matter_name}</h1><Badge tone={status.tone}>{status.label}</Badge></div>
        <p className="mt-1 text-sm text-muted">{order.reference} · {FORMAT_LABEL[order.transcript_type] ?? words(order.transcript_type)} · {words(order.delivery_tier)} turnaround</p>
      </div>
      <Card><OrderProgress status={order.status} /></Card>
      <InlineError message={failure} />
      {!!order.deliveries?.length && <Deliveries order={order} busy={busy} act={act} />}
      <div className="grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Files order={order} open={intakeOpen} busy={busy} act={act} />
          {!!order.deliveries?.length && <Revisions order={order} busy={busy} act={act} />}
        </div>
        <div className="space-y-6">
          <QuoteCard order={order} open={intakeOpen} busy={busy} act={act} />
          <Card>
            <CardTitle>Timeline</CardTitle>
            <ol className="space-y-3 border-l-2 border-line pl-4 text-sm">
              {order.timeline?.map((e, i) => <li key={i} className="text-navy">{e.label}<span className="block text-xs text-muted">{dateTime(e.at)}</span></li>)}
            </ol>
            {!order.timeline?.length && <p className="text-sm text-muted">No activity recorded yet.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function QuoteCard({ order, open, busy, act }: { order: Order; open: boolean; busy: boolean; act: Act }) {
  const quote = order.quote;
  if (!quote) return <Card><CardTitle>Quote</CardTitle><p className="text-sm text-muted">Our team is reviewing your requirements. We&apos;ll notify you when your quote is ready.</p></Card>;
  const bespoke = quote.payment_plan === "bespoke";
  const settled = quote.payment_status === "paid" || quote.payment_status === "secured";
  return (
    <Card>
      <CardTitle>Quote</CardTitle>
      <p className="font-display text-3xl font-bold text-navy">{money(quote.amount, quote.currency)}</p>
      <p className="mt-1 text-sm text-muted">{PAYMENT_LABEL[quote.payment_status] ?? words(quote.payment_status)}{quote.payment_status === "unpaid" ? ` · valid until ${dateTime(quote.expires_at)}` : ""}</p>
      {bespoke && !settled && <p className="mt-3 text-sm text-muted">You pay a 50% deposit and authorize the rest before work starts. The balance is charged when we deliver.</p>}
      {quote.payment_status !== "paid" && (open || bespoke) && (
        <Button className="mt-4 w-full" disabled={busy} onClick={() => void act(async () => window.location.assign((await productionApi.checkout(order.id)).url))}>
          {!bespoke ? "Accept quote and pay" : quote.payment_status === "unpaid" ? "Accept quote and pay 50% deposit" : "Authorize or renew the balance"}
        </Button>
      )}
      <Link href={`/client/invoices?order=${order.id}`} className="mt-4 inline-block text-sm font-semibold text-violet">{quote.payment_status === "paid" ? "View receipt" : "View invoice"}</Link>
    </Card>
  );
}

function Files({ order, open, busy, act }: { order: Order; open: boolean; busy: boolean; act: Act }) {
  const [kind, setKind] = useState<UploadKind>("recording");
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);

  async function send(files: File[]) {
    await act(async () => {
      try {
        for (const file of files) {
          setUpload({ name: file.name, percent: 0 });
          await productionApi.upload(order.id, file, kind, (percent) => setUpload({ name: file.name, percent }));
        }
      } finally { setUpload(null); }
    });
  }
  return (
    <Card>
      <CardTitle>Files</CardTitle>
      {order.media.length === 0 && <p className="text-sm text-muted">No files uploaded yet.</p>}
      <ul className="divide-y divide-line-neutral text-sm text-navy">
        {order.media.map((m, i) => {
          const scan = SCAN[m.scan_status as keyof typeof SCAN] ?? SCAN.pending;
          return (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>{FILE_KIND[m.kind] ?? "Reference document"} {i + 1}<span className="block text-xs text-muted">{(m.size_bytes / 1_000_000).toFixed(1)} MB{m.duration_seconds != null ? ` · ${formatDuration(m.duration_seconds)}` : ""}</span></span>
              <span className="flex flex-wrap items-center gap-3">
                <Badge tone={scan.tone}>{scan.label}</Badge>
                {open && m.scan_status === "pending" && <button type="button" disabled={busy} className="font-semibold text-violet" onClick={() => void act(() => productionApi.verifyUpload(order.id, m.id))}>Check again</button>}
                {open && (!order.quote || order.quote.payment_status === "unpaid") && <button type="button" disabled={busy} className="font-semibold text-error" onClick={() => void act(() => productionApi.removeUpload(order.id, m.id))}>Remove</button>}
              </span>
            </li>
          );
        })}
      </ul>
      {open && (
        <div className="mt-4 grid gap-3 border-t border-line-neutral pt-4 text-sm text-navy sm:grid-cols-2">
          <label>File type
            <select value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as UploadKind)} className={inputClass}>
              <option value="recording">Recording</option><option value="reference">Reference document</option><option value="transcript">Transcript to proofread</option>
            </select>
          </label>
          <label>{kind === "recording" ? "Choose recordings" : "Choose PDF or DOCX files"}
            <input type="file" multiple disabled={busy} accept={kind === "recording" ? ".mp3,.wav,.m4a,.ogg,.webm,.mp4" : ".pdf,.docx"} className={inputClass}
              onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void send(files); }} />
          </label>
          {upload && (
            <div className="sm:col-span-2" role="status">
              <p className="mb-1 break-all">{upload.percent < 100 ? `Uploading ${upload.name}: ${upload.percent}%` : `Checking ${upload.name}…`}</p>
              <progress value={upload.percent} max={100} aria-label="Upload progress" className="h-2 w-full accent-violet" />
              <p className="mt-1 text-xs text-muted">Keep this page open until the check finishes.</p>
            </div>
          )}
          {!upload && <p className="text-xs text-muted sm:col-span-2">Every file is scanned, and we measure each recording&apos;s length before work starts.</p>}
        </div>
      )}
    </Card>
  );
}

function Deliveries({ order, busy, act }: { order: Order; busy: boolean; act: Act }) {
  const links = (d: Delivery, volume?: number) =>
    [false, ...(d.redacted ? [true] : [])].flatMap((redacted) => (["pdf", "docx"] as const).map((format) => (
      <button key={`${format}-${redacted}`} type="button" disabled={busy} className="font-semibold text-violet" onClick={() => void act(() => downloadDelivery(order.id, order.reference, d, format, redacted, volume))}>
        {redacted ? "Redacted " : ""}{format.toUpperCase()}
      </button>
    )));
  return (
    <Card>
      <CardTitle>Your transcript</CardTitle>
      <ul className="divide-y divide-line-neutral text-sm text-navy">
        {order.deliveries!.map((d, i) => (
          <li key={d.id} className="py-3 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3"><span><strong>Version {d.version}</strong>{i === 0 && order.deliveries!.length > 1 ? " (latest)" : ""}<span className="block text-xs text-muted">{dateTime(d.created_at)}</span></span><span className="flex flex-wrap gap-4">{links(d)}</span></div>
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
      {clientStatus(order.status).step === 3 ? (
        <form className="mt-3 space-y-3 text-sm text-navy" onSubmit={(e) => { e.preventDefault(); void act(async () => { await productionApi.revision(order.id, reason); setReason(""); }); }}>
          <label className="block">What should we correct?<textarea required minLength={10} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Include the page and line, or the time in the recording" className={inputClass} /></label>
          <Button disabled={busy}>Request revision</Button>
        </form>
      ) : <p className="mt-3 text-sm text-muted">Your revision is in progress.</p>}
    </Card>
  );
}
