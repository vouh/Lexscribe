"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { downloadDelivery } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateTime, money, ORDER_STATUS, PAYMENT_LABEL, words } from "@/lib/order-labels";
import { formatDuration } from "@/lib/utils";
import { taskType } from "@/lib/worker-labels";
import { OrderStageControl } from "@/components/production/order-stage-control";
import { PushToClient } from "@/components/production/push-to-client";

const PROTECTED_CASES = ["juvenile", "termination", "parental_rights"];

function readable(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map((v) => (typeof v === "object" ? readable(v) : String(v))).join(", ") : "—";
  if (typeof value === "object") {
    const parts = Object.entries(value).filter(([, v]) => v !== "" && v !== null).map(([k, v]) => `${words(k)}: ${readable(v)}`);
    return parts.join("; ") || "—";
  }
  // Stored choices such as texas_ufm read as words; anything the client typed is shown as written.
  return typeof value === "string" && /^[a-z]+(_[a-z]+)*$/.test(value) ? words(value) : String(value);
}

export default function AdminOrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, error, loading, reload } = useResource(() => operationsApi.order(orderId), [orderId]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function act(work: () => Promise<unknown>, done = "") {
    setBusy(true); setFailure(null); setNotice("");
    try { await work(); setNotice(done); reload(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); }
  }
  if (loading && !order) return <LoadingCard rows={8} />;
  if (error || !order) return <ErrorCard error={error} onRetry={reload} />;

  const status = ORDER_STATUS[order.status];
  const inIntake = ["order_received", "intake_review"].includes(order.status);

  function issueQuote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void act(() => operationsApi.issueQuote(orderId, {
      amount: String(form.get("amount")), reason: String(form.get("reason")), payment_plan: String(form.get("payment_plan")),
    }), "Quote issued.");
  }
  function protect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const identities: Record<string, string> = {};
    for (const line of String(new FormData(e.currentTarget).get("identities")).split("\n").filter((l) => l.trim())) {
      const at = line.lastIndexOf("=");
      if (at < 1 || !line.slice(at + 1).trim()) { setFailure("Write each line as Full Name = Initials."); return; }
      identities[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    void act(() => operationsApi.protectIdentities(orderId, identities), "Protected identities confirmed.");
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/orders" className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm transition-colors hover:bg-amber-hover"><ArrowLeft className="size-4" aria-hidden /> Back to orders</Link>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold break-words text-navy">{order.matter_name}</h1>
          <Badge tone={status?.tone ?? "neutral"}>{status?.staff ?? words(order.status)}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">{order.reference} · {order.client.name} · {order.client.email}</p>
      </div>
      <InlineError message={failure} />
      {notice && <p role="status" className="rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}

      {order.deliveries?.[0] && <Card>
        <CardTitle>Finished transcript</CardTitle>
        <PushToClient orderId={order.id} reference={order.reference} title={order.matter_name} latest={order.deliveries[0]} payment={order.quote?.payment_status} onChanged={reload} />
      </Card>}

      <Card>
        <CardTitle>Stage</CardTitle>
        <OrderStageControl orderId={order.id} stage={order.stage} payment={order.quote?.payment_status} onChanged={reload} />
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle>Quote and payment</CardTitle>
          {order.quote ? (
            <p className="text-sm text-navy">
              <strong className="font-display text-2xl">{money(order.quote.amount, order.quote.currency)}</strong>
              <span className="mt-1 block text-muted">
                {PAYMENT_LABEL[order.quote.payment_status] ?? words(order.quote.payment_status)} · {order.quote.payment_plan === "bespoke" ? "50% deposit" : "Full prepayment"} · valid until {dateTime(order.quote.expires_at)}
              </span>
            </p>
          ) : <p className="text-sm text-muted">This order needs a reviewed quote.</p>}
          {inIntake && (
            <form onSubmit={issueQuote} className="mt-5 grid gap-3 border-t border-line-neutral pt-4 text-sm text-navy sm:grid-cols-2">
              <label>Agreed amount (USD)<input name="amount" type="number" min=".01" step=".01" required className={inputClass} /></label>
              <label>Payment terms
                <select name="payment_plan" className={inputClass}><option value="full">Full prepayment</option><option value="bespoke">50% deposit, balance authorized</option></select>
              </label>
              <label className="sm:col-span-2">Reason<input name="reason" minLength={5} required className={inputClass} /></label>
              <div className="flex flex-wrap gap-3 sm:col-span-2">
                <Button variant="secondary" disabled={busy}>Issue reviewed quote</Button>
                <Button type="button" disabled={busy} onClick={() => void act(() => operationsApi.approveIntake(orderId), "Intake approved. The order can be assigned.")}>Approve intake</Button>
              </div>
              <p className="text-xs text-muted sm:col-span-2">Approval needs verified payment, scanned recordings and a matching audio duration.</p>
            </form>
          )}
        </Card>

        <Card>
          <CardTitle action={<Link href="/admin/finance" className="text-sm font-semibold text-violet">All margins</Link>}>Order margin</CardTitle>
          <dl className="space-y-2 text-sm text-navy">
            <div className="flex justify-between"><dt>Client price</dt><dd>{order.margin.price ? money(order.margin.price, order.margin.currency ?? "USD") : "Not quoted"}</dd></div>
            {order.margin.costs.map((c) => <div key={c.currency} className="flex justify-between"><dt>Agreed worker pay ({c.currency})</dt><dd>{money(c.amount, c.currency)}</dd></div>)}
            <div className="flex justify-between border-t border-line-neutral pt-2 font-semibold"><dt>Margin</dt>
              <dd>{order.margin.price && !order.margin.costs.length ? "Pay not set" : order.margin.margin !== null ? `${money(order.margin.margin, order.margin.currency ?? "USD")} (${order.margin.margin_pct}%)` : "Not comparable"}</dd></div>
          </dl>
          {order.margin.margin === null && order.margin.costs.length > 0 && <p className="mt-3 text-xs text-muted">Pay in a different currency is never converted automatically.</p>}
        </Card>
      </div>

      <Card>
        <CardTitle action={<Link href="/admin/tasks" className="text-sm font-semibold text-violet">Manage tasks</Link>}>Tasks</CardTitle>
        {order.tasks.length === 0 ? <p className="text-sm text-muted">No tasks created yet.</p> : (
          <DataTable headers={["Task type", "Worker", "Status", "Due", "Pay"]}>
            {order.tasks.map((t) => (
              <tr key={t.id}><td>{taskType(t.role)}</td><td>{t.worker ?? "Open"}</td><td>{words(t.status)}</td><td>{dateTime(t.due_at)}</td><td>{money(t.pay, t.currency)}</td></tr>
            ))}
          </DataTable>
        )}
      </Card>

      {PROTECTED_CASES.includes(String(order.intake?.case_type)) && (
        <Card>
          <CardTitle>Protected identities</CardTitle>
          <form onSubmit={protect} className="space-y-3 text-sm text-navy">
            <label className="block">Approved names, one per line, as Full Name = Initials<textarea name="identities" rows={3} required className={inputClass} /></label>
            <Button disabled={busy} variant="secondary">Confirm protected identities</Button>
          </form>
        </Card>
      )}

      {order.revisions.length > 0 && (
        <Card>
          <CardTitle>Revision requests</CardTitle>
          <ul className="divide-y divide-line-neutral">
            {order.revisions.map((r) => (
              <li key={r.id} className="py-4 text-sm text-navy first:pt-0">
                <p>{r.reason}</p>
                <p className="mt-1 text-xs text-muted">{words(r.status)} · {dateTime(r.created_at)}{r.decision_notes ? ` · ${r.decision_notes}` : ""}</p>
                {r.status === "requested" && (
                  <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => {
                    e.preventDefault();
                    const approve = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "approve";
                    const notes = String(new FormData(e.currentTarget).get("notes"));
                    void act(() => operationsApi.decideRevision(r.id, approve, notes), approve ? "Revision approved." : "Revision rejected.");
                  }}>
                    <label className="min-w-60 flex-1">Decision notes<input name="notes" required minLength={5} className={inputClass} /></label>
                    <Button disabled={busy} value="approve">Approve</Button>
                    <Button disabled={busy} variant="secondary" value="reject">Reject</Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle>Files</CardTitle>
          {order.media.length === 0 && <p className="text-sm text-muted">The client has not uploaded any files.</p>}
          <ul className="divide-y divide-line-neutral text-sm text-navy">
            {order.media.map((m, i) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span>File {i + 1} · {words(m.kind)}{m.duration_seconds != null ? ` · ${formatDuration(m.duration_seconds)}` : ""}</span>
                <Badge tone={m.scan_status === "clean" ? "success" : m.scan_status === "pending" ? "warning" : "error"}>{words(m.scan_status)}</Badge></li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>Deliveries</CardTitle>
          {!order.deliveries?.length && <p className="text-sm text-muted">Nothing delivered yet.</p>}
          <ul className="divide-y divide-line-neutral text-sm text-navy">
            {order.deliveries?.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>Version {d.version} · {dateTime(d.created_at)}{d.volumes.length ? ` · ${d.volumes.length} volumes` : ""}</span>
                <span className="flex gap-3">{(["pdf", "docx"] as const).map((f) => (
                  <button key={f} type="button" className="font-semibold text-violet" onClick={() => void act(() => downloadDelivery(orderId, order.reference, d, f))}>{f.toUpperCase()}</button>
                ))}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardTitle>Intake</CardTitle>
        {order.intake ? (
          <dl className="grid gap-4 text-sm text-navy sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(order.intake).map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{words(key)}</dt><dd className="break-words">{readable(value)}</dd></div>)}
          </dl>
        ) : <p className="text-sm text-muted">This order has no saved intake.</p>}
      </Card>

      <Card>
        <CardTitle>History</CardTitle>
        <ol className="space-y-3 border-l-2 border-line pl-4 text-sm">
          {order.history.map((h) => <li key={h.id}><span className="font-semibold text-navy">{words(h.action)}</span><span className="block text-xs text-muted">{h.actor} · {dateTime(h.created_at)}</span></li>)}
        </ol>
      </Card>
    </div>
  );
}
