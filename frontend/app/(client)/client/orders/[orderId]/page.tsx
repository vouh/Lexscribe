"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { productionApi, downloadDelivery } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

export default function OrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, error, loading, reload } = useResource(() => productionApi.order(orderId), [orderId]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [fileKind, setFileKind] = useState<"recording" | "reference" | "transcript">("recording");
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setMessage("");
    try { await work(); reload(); } catch(e) { setMessage(errorMessage(e)); } finally { setBusy(false); }
  }
  if (loading && !order) return <LoadingCard rows={4} />;
  if (error || !order) return <ErrorCard error={error} onRetry={reload} />;
  const uploadOpen = ["order_received", "intake_review"].includes(order.status);
  return <div className="space-y-4">
    <Link href="/client/orders" className="text-sm text-violet">Back to orders</Link>
    <Card><p className="text-xs text-muted">{order.reference}</p><h1 className="font-display text-2xl text-navy">{order.matter_name}</h1>
      <p className="my-2 text-sm text-muted">{order.status.replaceAll("_", " ")}</p>
      {order.quote ? <div className="space-y-2 text-sm text-navy">
        <p>Quote · {order.quote.currency} {order.quote.amount} · {order.quote.payment_status}</p>
        <p>Valid until {new Date(order.quote.expires_at).toLocaleString()}</p>
        {order.quote.payment_status !== "paid" && (uploadOpen || order.quote.payment_plan === "bespoke") && <Button disabled={busy} onClick={() => void act(async () => {
          const result = await productionApi.checkout(orderId); window.location.assign(result.url);
        })}>{order.quote.payment_plan === "bespoke"
          ? order.quote.payment_status === "unpaid" ? "Accept quote and pay 50% deposit" : "Authorize / renew remaining balance"
          : "Accept quote and pay securely"}</Button>}
        {order.quote.payment_plan === "bespoke" && <p>A 50% deposit and authorization of the remaining balance are required before work starts. The balance is captured on approved delivery.</p>}
        <Link href={`/client/invoices?order=${orderId}`} className="ml-3 text-violet">View invoice / receipt</Link>
      </div> : <p className="text-sm text-muted">Our team will review your requirements and issue a quote.</p>}
    </Card>
    <Card><h2 className="font-semibold text-navy">Files</h2>
      <ul className="my-3 space-y-2 text-sm text-muted">
        {order.media.map((m,i) => <li key={m.id}>File {i+1} · {m.kind === "original" ? "Recording" : m.kind === "source_transcript" ? "Source transcript" : "Reference"} · {m.scan_status}
          {m.duration_seconds != null ? ` · ${m.duration_seconds}s` : ""}
          {uploadOpen && m.scan_status === "pending" && <button disabled={busy} className="ml-3 text-violet" onClick={() => void act(async () => {
            const { api } = await import("@/lib/api/client"); await api(`/client/orders/${orderId}/uploads/${m.id}/complete`, { method: "POST" });
          })}>Retry verification</button>}
          {uploadOpen && (!order.quote || order.quote.payment_status === "unpaid") && <button disabled={busy} className="ml-3 text-error" onClick={() => void act(async () => {
            const { api } = await import("@/lib/api/client"); await api(`/client/orders/${orderId}/uploads/${m.id}`, { method: "DELETE" });
          })}>Remove from order</button>}
        </li>)}
      </ul>
      {uploadOpen && <div className="flex flex-wrap items-center gap-3">
        <select aria-label="File category" value={fileKind} onChange={e=>setFileKind(e.target.value as typeof fileKind)} className="rounded-btn border border-line bg-surface p-2 text-sm">
          <option value="recording">Recording</option><option value="reference">Reference document</option>
          <option value="transcript">Source transcript for proofreading</option>
        </select>
        <input type="file" disabled={busy} accept={fileKind === "recording" ? "audio/*,video/*" : ".pdf,.docx"} aria-label="Upload file"
          onChange={e => { const file=e.target.files?.[0]; if(file) void act(() => productionApi.upload(orderId,file,fileKind)); e.target.value=""; }} />
        <p className="text-xs text-muted">Files remain quarantined until scanning and duration checks complete.</p>
      </div>}
    </Card>
    {!!order.deliveries?.length && <Card><h2 className="font-semibold text-navy">Approved delivery versions</h2>
      {order.deliveries.map(v => <div key={v.id} className="my-3 flex flex-wrap gap-4 text-sm">
        <span>Version {v.version}</span>
        {(["pdf","docx"] as const).map(f => <button key={f} className="text-violet" onClick={() => void act(() => downloadDelivery(orderId,v.id,f))}>Download {f.toUpperCase()}</button>)}
        {v.redacted && (["pdf","docx"] as const).map(f => <button key={`redacted-${f}`} className="text-violet" onClick={() => void act(() => downloadDelivery(orderId,v.id,f,true))}>Redacted {f.toUpperCase()}</button>)}
      </div>)}
    </Card>}
    {!!order.deliveries?.length && <Card><h2 className="font-semibold text-navy">Revision requests</h2>
      {order.revisions?.map(r => <p className="my-2 text-sm text-muted" key={r.id}>{r.status} · {r.reason} {r.decision_notes ? `· ${r.decision_notes}` : ""}</p>)}
      {["delivered","settlement_eligible"].includes(order.status) && <form className="mt-3 space-y-2" onSubmit={e=>{
        e.preventDefault(); void act(async()=>{await productionApi.revision(orderId,reason);setReason("");});
      }}>
        <textarea className="w-full rounded-btn border border-line bg-surface p-3 text-sm" required minLength={10}
          aria-label="Requested corrections" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Describe the correction and audio timestamp…" />
        <Button disabled={busy}>Request revision</Button>
      </form>}
    </Card>}
    {busy && <p role="status" className="text-sm text-muted">Processing…</p>}
    {message && <p role="alert" className="text-sm text-error">{message}</p>}
  </div>;
}
