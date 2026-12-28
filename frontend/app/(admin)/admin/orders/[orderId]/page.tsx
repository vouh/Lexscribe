"use client";

import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { downloadDelivery } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, dateTime, money, PAYMENT_LABEL, stageInfo, words } from "@/lib/order-labels";
import { statusMeta, taskType } from "@/lib/worker-labels";
import { OrderStageControl } from "@/components/production/order-stage-control";
import { PushToClient } from "@/components/production/push-to-client";
import { StartWork } from "@/components/production/start-work";
import { UploadedFiles } from "@/components/production/file-preview";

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

/** Something an admin rarely needs, closed until asked for. */
function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group text-sm text-navy">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-semibold focus-visible:outline-2 focus-visible:outline-violet [&::-webkit-details-marker]:hidden">
        {title}<ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

function Fact({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 ${strong ? "font-semibold" : ""}`}><dt className={strong ? undefined : "text-muted"}>{label}</dt><dd className="text-right">{children}</dd></div>;
}

type Entry = { id: string; action: string; actor: string; created_at: string };
/** The same person doing the same thing again in a row becomes one line with a count. */
function grouped(history: Entry[]) {
  const rows: (Entry & { times: number })[] = [];
  for (const entry of history) {
    const last = rows.at(-1);
    if (last && last.action === entry.action && last.actor === entry.actor) last.times += 1;
    else rows.push({ ...entry, times: 1 });
  }
  return rows;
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

  const stage = stageInfo(order.stage);
  const currency = order.margin.currency ?? "USD";
  const [latest, ...older] = order.deliveries ?? [];
  const asked = order.revisions.filter((revision) => revision.status === "requested");
  const answered = order.revisions.filter((revision) => revision.status !== "requested");
  const inIntake = ["order_received", "intake_review"].includes(order.status);
  const notStarted = (inIntake || order.status === "eligibility_check") && !order.tasks.some((task) => task.status !== "declined");
  const unpaid = order.commercial_gate_required && !["paid", "secured", "deposit_paid"].includes(order.quote?.payment_status ?? "");

  function issueQuote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void act(() => operationsApi.issueQuote(orderId, {
      amount: String(form.get("amount")), reason: String(form.get("reason")),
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
      <header>
        <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-navy"><ArrowLeft className="size-4" aria-hidden />Orders</Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold break-words text-navy">{order.matter_name}</h1>
          <Badge tone={stage.tone}>{stage.label}</Badge>
        </div>
        <p className="mt-1 text-sm break-words text-muted">{order.reference} · <span title={order.client.email}>{order.client.name}</span></p>
      </header>
      <InlineError message={failure} />
      {notice && <p role="status" className="rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {asked.map((r) => (
            <Card key={r.id}>
              <CardTitle>Correction requested</CardTitle>
              <form className="space-y-4 text-sm text-navy" onSubmit={(e) => {
                e.preventDefault();
                const approve = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "approve";
                const notes = String(new FormData(e.currentTarget).get("notes"));
                void act(() => operationsApi.decideRevision(r.id, approve, notes), approve ? "Correction approved. The worker has been told." : "Correction rejected.");
              }}>
                <p className="whitespace-pre-wrap break-words">{r.reason}</p>
                <label className="block">Your note<input name="notes" required minLength={5} className={inputClass} /></label>
                <div className="flex gap-3"><Button disabled={busy} value="approve">Approve</Button><Button disabled={busy} variant="secondary" value="reject">Reject</Button></div>
              </form>
            </Card>
          ))}

          {notStarted && <StartWork orderId={orderId} unpaid={unpaid} onStarted={() => { setNotice("Work started. The worker and the client have been told."); reload(); }} />}

          {latest && <Card>
            <CardTitle>Finished document</CardTitle>
            <PushToClient compact orderId={order.id} reference={order.reference} title={order.matter_name} latest={latest} payment={order.quote?.payment_status} onChanged={reload} />
            {older.length > 0 && <ul className="mt-4 space-y-2 border-t border-line-neutral pt-4 text-sm text-muted">
              {older.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>Version {d.version} · {dateOnly(d.created_at)}</span>
                  <span className="flex gap-3">{d.formats.map((f) => (
                    <button key={f} type="button" disabled={busy} aria-label={`Download version ${d.version} as ${f === "pdf" ? "PDF" : "Word"}`} className="font-semibold text-violet hover:underline" onClick={() => void act(() => downloadDelivery(orderId, order.reference, d, f))}>{f === "pdf" ? "PDF" : "Word"}</button>
                  ))}</span>
                </li>
              ))}
            </ul>}
          </Card>}

          <UploadedFiles order={order} title="Client's files" showUnready />

          {order.intake?.reference_notes ? <Card><CardTitle>Client&apos;s instructions</CardTitle><p className="text-sm whitespace-pre-wrap break-words text-navy">{String(order.intake.reference_notes)}</p></Card> : null}

          {order.tasks.length > 0 && <Card>
            <CardTitle action={<Link href="/admin/tasks" className="text-sm font-semibold text-violet hover:underline">Manage</Link>}>Tasks</CardTitle>
            <ul className="divide-y divide-line-neutral text-sm text-navy">
              {order.tasks.map((t) => {
                const meta = statusMeta[t.status as keyof typeof statusMeta];
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1 basis-40"><p className="font-semibold break-words">{t.worker ?? "Open to claim"}</p><p className="text-xs text-muted">{taskType(t.role)} · Due {dateOnly(t.due_at)}</p></div>
                    <Badge tone={meta?.tone ?? "neutral"}>{meta?.label ?? words(t.status)}</Badge>
                    <span className="w-20 text-right tabular-nums">{money(t.pay, t.currency)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>}
        </div>

        <aside aria-label="Order summary">
          <Card className="space-y-5 text-sm text-navy">
            <div><p className="mb-2 font-semibold">Stage the client sees</p><OrderStageControl compact orderId={order.id} stage={order.stage} payment={order.quote?.payment_status} onChanged={reload} /></div>
            <dl className="space-y-2.5 border-t border-line-neutral pt-5">
              <Fact label="Price">{order.quote ? money(order.quote.amount, order.quote.currency) : "Not quoted"}</Fact>
              {order.quote && <Fact label="Payment">{PAYMENT_LABEL[order.quote.payment_status] ?? words(order.quote.payment_status)}</Fact>}
              {order.margin.costs.map((c) => <Fact key={c.currency} label={order.margin.costs.length > 1 ? `Worker pay (${c.currency})` : "Worker pay"}>{money(c.amount, c.currency)}</Fact>)}
              {order.margin.margin !== null && order.margin.costs.length > 0 && <Fact label="Margin" strong>{money(order.margin.margin, currency)} ({order.margin.margin_pct}%)</Fact>}
            </dl>
            {order.margin.price && order.margin.margin === null && order.margin.costs.length > 0 && <p className="text-xs text-muted">No margin: pay is in another currency.</p>}
            {inIntake && <div className="border-t border-line-neutral">
              <Fold title={order.quote ? "Change price" : "Set a price"} open={!order.quote}>
                <form onSubmit={issueQuote} className="space-y-3">
                  <label className="block">Amount (USD)<input name="amount" type="number" min=".01" step=".01" required className={inputClass} /></label>
                  <label className="block">Reason<input name="reason" minLength={5} required className={inputClass} /></label>
                  <Button variant="secondary" className="w-full" disabled={busy}>Send price to client</Button>
                </form>
              </Fold>
            </div>}
          </Card>
        </aside>
      </div>

      <section aria-label="More about this order" className="divide-y divide-line-neutral rounded-card border border-line/60 bg-surface px-5 shadow-card">
        {PROTECTED_CASES.includes(String(order.intake?.case_type)) && <Fold title="Protected names" open={notStarted}>
          <form onSubmit={protect} className="space-y-3">
            <label className="block">One per line, as Full Name = Initials<textarea name="identities" rows={3} required className={inputClass} /></label>
            <Button disabled={busy} variant="secondary">Confirm names</Button>
          </form>
        </Fold>}
        {order.intake && <Fold title="Order details">
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(order.intake).filter(([key, value]) => key !== "reference_notes" && readable(value) !== "—").map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{words(key)}</dt><dd className="break-words">{readable(value)}</dd></div>)}
          </dl>
        </Fold>}
        {answered.length > 0 && <Fold title="Past corrections">
          <ul className="space-y-4">{answered.map((r) => <li key={r.id}><p className="break-words">{r.reason}</p><p className="mt-1 text-xs text-muted">{words(r.status)} · {dateTime(r.created_at)}{r.decision_notes ? ` · ${r.decision_notes}` : ""}</p></li>)}</ul>
        </Fold>}
        <Fold title="History">
          {!order.history.length ? <p className="text-muted">Nothing yet.</p> : <ol className="max-h-96 space-y-3 overflow-y-auto" tabIndex={0} aria-label="Order history">
            {grouped(order.history).map((h) => <li key={h.id} className="flex flex-wrap justify-between gap-x-4"><span>{words(h.action)}{h.times > 1 && <span className="text-muted"> × {h.times}</span>}</span><span className="text-xs text-muted">{h.actor} · {dateTime(h.created_at)}</span></li>)}
          </ol>}
        </Fold>
      </section>
    </div>
  );
}
