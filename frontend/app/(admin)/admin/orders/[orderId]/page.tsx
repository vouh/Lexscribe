"use client";

import Link from "next/link";
import { OrderControls } from "@/components/production/order-controls";
import { ArrowLeft, ChevronDown, Receipt } from "lucide-react";
import { useParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { downloadDelivery } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { PRICES, useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, dateTime, money, FORMAT_LABEL, PAYMENT_LABEL, stageInfo, words } from "@/lib/order-labels";
import { statusMeta, taskType } from "@/lib/worker-labels";
import { OrderStageControl } from "@/components/production/order-stage-control";
import { PushToClient } from "@/components/production/push-to-client";
import { StartWork } from "@/components/production/start-work";
import { UploadedFiles } from "@/components/production/file-preview";
import { ClientDownloadSwitch } from "@/components/production/client-download-switch";
import { OrderInvoice } from "@/components/invoices/order-invoice";
import { ApplyTemplate } from "@/components/formats/apply-template";
import { DocumentViewer } from "@/components/documents/document-viewer";

const PROTECTED_CASES = ["juvenile", "termination", "parental_rights"];

function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return <details open={open} className="group text-sm text-navy">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-violet [&::-webkit-details-marker]:hidden">
      {title}<ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
    </summary>
    <div className="pb-3">{children}</div>
  </details>;
}

export default function AdminOrderPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { data: order, error, loading, reload } = useResource(() => operationsApi.order(orderId), [orderId]);
  const can = useCan();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState(false);
  const [invoicing, setInvoicing] = useState(false);

  async function act(work: () => Promise<unknown>, done = "") {
    setBusy(true); setFailure(null); setNotice("");
    try { await work(); setNotice(done); reload(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); }
  }
  if (loading && !order) return <LoadingCard rows={8} />;
  if (error || !order) return <ErrorCard error={error} onRetry={reload} />;

  const stage = stageInfo(order.stage);
  const currency = order.margin.currency ?? "USD";
  const internal = order.intake?.company_owned === true;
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

  return <div className="w-full min-w-0 space-y-4">
    <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-navy"><ArrowLeft className="size-4" aria-hidden />Orders</Link>
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="mt-1 break-words font-display text-xl font-semibold text-navy">{order.matter_name || "Order"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={stage.tone}>{stage.label}</Badge>
          {!internal && can("finance.view") && <Button className="px-4 py-2" onClick={() => setInvoicing(true)}><Receipt className="size-4" aria-hidden />Invoice</Button>}
          {!internal && can("orders.send") && <ClientDownloadSwitch orderId={order.id} mode={order.client_download} onChanged={reload} />}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line-neutral pt-4 text-sm text-navy sm:grid-cols-4">
        {[["Owner", order.client.name], ["Ordered", dateOnly(order.created_at)], ["Format", FORMAT_LABEL[order.transcript_type] ?? words(order.transcript_type)], ["Turnaround", words(order.delivery_tier)]].map(([label, value]) =>
          <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>)}
      </dl>
    </Card>
    <InlineError message={failure} />
    {notice && <p role="status" className="text-sm text-success-ink">{notice}</p>}

    <Card className="p-4">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm text-navy lg:grid-cols-4">
        {!internal && can(...PRICES) && <div><dt className="text-xs text-muted">Price</dt><dd className="mt-1 font-semibold tabular-nums">{order.quote ? money(order.quote.amount, order.quote.currency) : "Awaiting quote"}</dd></div>}
        {!internal && <div><dt className="text-xs text-muted">Payment</dt><dd className="mt-1 font-semibold">{order.quote ? PAYMENT_LABEL[order.quote.payment_status] ?? words(order.quote.payment_status) : "—"}</dd></div>}
        <div><dt className="text-xs text-muted">Expert pay</dt><dd className="mt-1 font-semibold tabular-nums">{order.margin.costs.length ? order.margin.costs.map((c) => money(c.amount, c.currency)).join(" · ") : "—"}</dd></div>
        {!internal && can(...PRICES) && <div><dt className="text-xs text-muted">Margin</dt><dd className="mt-1 font-semibold tabular-nums">{order.margin.margin !== null ? money(order.margin.margin, currency) : "—"}</dd></div>}
      </dl>
      {!internal && can("orders.edit") && <div className="mt-3 border-t border-line-neutral">
        <Fold title="Update stage"><OrderStageControl compact orderId={order.id} stage={order.stage} payment={order.quote?.payment_status} onChanged={reload} invoiceSent={order.invoice_sent} onInvoice={can("finance.view") ? () => setInvoicing(true) : undefined} /></Fold>
      </div>}
      {inIntake && !internal && can("orders.quote") && <div className="border-t border-line-neutral">
        <Fold title={order.quote ? "Change quote" : "Issue quote"} open={!order.quote}>
          <form onSubmit={issueQuote} className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_auto]">
            <label>Amount (USD)<input name="amount" type="number" min=".01" step=".01" required className={inputClass} /></label>
            <label>Quote note<input name="reason" minLength={5} required className={inputClass} /></label>
            <Button disabled={busy}>Issue quote</Button>
          </form>
        </Fold>
      </div>}
    </Card>

    {asked.map((r) => <Card key={r.id} className="space-y-3 p-4">
      <h2 className="font-semibold text-navy">Correction requested</h2>
      <form className="space-y-3 text-sm text-navy" onSubmit={(e) => {
        e.preventDefault();
        const approve = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "approve";
        const notes = String(new FormData(e.currentTarget).get("notes"));
        void act(() => operationsApi.decideRevision(r.id, approve, notes), approve ? "Correction approved." : "Correction rejected.");
      }}>
        <p className="whitespace-pre-wrap break-words">{r.reason}</p>
        {can("orders.edit", "qa.approve") && <><label className="block">Note<input name="notes" required minLength={5} className={inputClass} /></label>
        <div className="flex gap-2"><Button disabled={busy} value="approve">Approve</Button><Button disabled={busy} variant="secondary" value="reject">Reject</Button></div></>}
      </form>
    </Card>)}
    {notStarted && can("orders.edit", "tasks.edit") && <StartWork orderId={orderId} unpaid={unpaid} onStarted={() => { setNotice("Work started."); reload(); }} />}

    <div className="w-full space-y-4">
      <div className="min-w-0 space-y-4">
        {latest && <Card className="space-y-3 p-4">
          <h2 className="font-semibold text-navy">Transcript</h2>
          {internal ? <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setViewing(true)}>View document</Button><ApplyTemplate orderId={order.id} onApplied={reload} /></div> :
            <PushToClient compact orderId={order.id} reference={order.reference} title={order.matter_name} latest={latest} payment={order.quote?.payment_status} download={order.client_download} canOpen={order.client_can_open} invoiceSent={order.invoice_sent} onChanged={reload} />}
          {older.length > 0 && <Fold title="Previous versions"><ul className="space-y-2 text-sm text-navy">
            {older.map((d) => <li key={d.id} className="flex flex-wrap justify-between gap-3">
              <span>Version {d.version} · {dateOnly(d.created_at)}</span><span className="flex gap-3">{d.formats.map((f) =>
                <button key={f} type="button" disabled={busy} className="font-semibold text-violet" aria-label={`Download version ${d.version} as ${f}`} onClick={() => void act(() => downloadDelivery(orderId, order.reference, d, f))}>{f === "pdf" ? "PDF" : "Word"}</button>)}</span>
            </li>)}
          </ul></Fold>}
        </Card>}
        <UploadedFiles order={order} title="Files" showUnready />
        {order.intake?.reference_notes ? <Card className="space-y-2 p-4"><h2 className="font-semibold text-navy">Instructions</h2><p className="whitespace-pre-wrap break-words text-sm text-navy">{String(order.intake.reference_notes)}</p></Card> : null}
      </div>
      <Card className="min-w-0 p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold text-navy">Experts</h2>
          {can("tasks.view") && <Link href="/admin/tasks" className="text-xs font-semibold text-violet hover:underline">Manage</Link>}
        </div>
        {order.taskers.length ? <div className="overflow-x-auto"><ul className="min-w-[42rem] divide-y divide-line-neutral">
          {order.taskers.map((person) => {
            const meta = statusMeta[person.status as keyof typeof statusMeta];
            const initials = person.worker.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("");
            return <li key={`${person.task_id}-${person.worker_id}`} className="grid grid-cols-[minmax(12rem,2fr)_minmax(8rem,1fr)_minmax(5rem,0.75fr)_minmax(8rem,1fr)_auto] items-center gap-5 py-3 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy-2 text-xs font-semibold text-on-navy">{initials}</span>
                <p className="truncate text-sm font-semibold text-navy" title={person.worker}>{person.worker}</p>
              </div>
              <p className="text-sm text-muted">{taskType(person.role)}</p>
              <p className="text-sm font-medium tabular-nums text-navy">{person.pay !== null ? money(person.pay, person.currency) : "—"}</p>
              <div><Badge tone={person.current ? meta?.tone ?? "neutral" : "neutral"}>{person.current ? meta?.label ?? words(person.status) : "Previously worked"}</Badge></div>
              {can("tasks.view") && <Link href={`/admin/tasks/${person.task_id}/details`} className="inline-flex items-center justify-center rounded-btn border border-line px-4 py-2 text-sm font-semibold text-navy hover:bg-cream">Details</Link>}
            </li>;
          })}
        </ul></div> : <p className="text-sm text-muted">No experts assigned.</p>}
      </Card>
    </div>

    {(PROTECTED_CASES.includes(String(order.intake?.case_type)) || answered.length > 0) && <Card className="divide-y divide-line-neutral px-4 py-0">
      {can("orders.edit", "tasks.edit") && PROTECTED_CASES.includes(String(order.intake?.case_type)) && <Fold title="Protected names" open={notStarted}>
        <form onSubmit={protect} className="space-y-3 text-sm text-navy">
          <label className="block">Full Name = Initials<textarea name="identities" rows={3} required className={inputClass} /></label>
          <Button disabled={busy} variant="secondary">Confirm names</Button>
        </form>
      </Fold>}
      {answered.length > 0 && <Fold title="Past corrections"><ul className="space-y-3 text-sm text-navy">{answered.map((r) => <li key={r.id}><p className="break-words">{r.reason}</p><p className="mt-1 text-xs text-muted">{words(r.status)} · {dateTime(r.created_at)}{r.decision_notes ? ` · ${r.decision_notes}` : ""}</p></li>)}</ul></Fold>}
    </Card>}
    {invoicing && <OrderInvoice orderId={order.id} onClose={() => setInvoicing(false)} onChanged={reload} />}
    {viewing && latest && <DocumentViewer orderId={order.id} reference={order.reference} title={order.matter_name} delivery={latest} onClose={() => setViewing(false)} />}
  <OrderControls orderId={orderId} onSaved={reload} />
  </div>;
}
