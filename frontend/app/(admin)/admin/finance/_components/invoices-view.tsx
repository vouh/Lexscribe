"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useFinancePeriod } from "./finance-period";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Eye, Plus, Receipt, Send } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { invoicesApi, type AdminInvoice } from "@/lib/api/invoices";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, dateTime, money, PAYMENT_LABEL, words } from "@/lib/order-labels";

const payment = (invoice: AdminInvoice) => invoice.expired ? "Expired" : PAYMENT_LABEL[invoice.quote.payment_status] ?? words(invoice.quote.payment_status);

export function InvoicesView() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const { query: period } = useFinancePeriod();
  const [paging, setPaging] = useState({ period, page: 0 });
  const page = paging.period === period ? paging.page : 0;
  const setPage = (next: number | ((value: number) => number)) => setPaging({ period, page: typeof next === "function" ? next(page) : next });
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<AdminInvoice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const requests = useRef(new Map<string, string>());
  const canEdit = useCan()("finance.edit");
  const { data, error, loading, reload } = useResource(() => invoicesApi.list(search, status, page, period), [search, status, page, period]);
  const invoices = data?.items.filter(invoice => invoice.quote != null) ?? [];

  async function open(invoice: AdminInvoice) {
    setBusy(invoice.id); setFailure(null); setMessage(null);
    try {
      const current = await invoicesApi.get(invoice.id);
      if (!current.quote) throw new Error("This order is awaiting a quote. Create an invoice first.");
      setPreview(current);
    }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); }
  }
  async function send(invoice: AdminInvoice) {
    setBusy(invoice.id); setFailure(null); setMessage(null);
    const request = requests.current.get(invoice.id) ?? crypto.randomUUID();
    requests.current.set(invoice.id, request);
    try {
      const updated = await invoicesApi.send(invoice.id, request);
      setPreview(updated); requests.current.delete(invoice.id); reload();
      setMessage(updated.email_configured ? "Invoice queued for email. The client can also view it in their account." : "The client was notified in their account. Email is queued until delivery is configured.");
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); }
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <FloatingSearch value={search} onChange={value => { setSearch(value); setPage(0); }} label="Search invoices" placeholder="Client or order" />
      <select aria-label="Invoice payment status" value={status} onChange={event => { setStatus(event.target.value); setPage(0); }} className={`${inputClass} w-auto`}>
        <option value="all">All statuses</option><option value="unpaid">Unpaid</option><option value="deposit_paid">Deposit paid</option><option value="secured">Secured</option><option value="paid">Paid</option><option value="refunded">Refunded</option>
      </select>
      {canEdit && <Button onClick={() => { setCreating(true); setFailure(null); setMessage(null); }}><Plus className="size-4" />Create invoice</Button>}
    </div>
    {!preview && <><InlineError message={failure} />{message && <p role="status" className="text-sm text-success-ink">{message}</p>}</>}
    {loading && !data ? <LoadingCard rows={5} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <Card>
      {!invoices.length ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><Receipt className="size-4" />No invoices found.</div> : <DataTable headers={["Invoice / order", "Client", "Total", "Payment", "Email", "Date", ""]} minWidth={950}>
        {invoices.map(invoice => <tr key={invoice.id}>
          <td><span className="block max-w-64 truncate font-semibold" title={invoice.matter_name}>{invoice.matter_name || "Order"}</span><span className="text-[11px] text-muted">{invoice.number}</span></td>
          <td><span className="block">{invoice.client_name}</span><span className="text-[11px] text-muted">{invoice.client_email}</span></td>
          <td className="whitespace-nowrap font-semibold tabular-nums">{money(invoice.quote.amount, invoice.quote.currency)}</td>
          <td><Badge tone={invoice.quote.payment_status === "paid" ? "success" : "warning"}>{payment(invoice)}</Badge></td>
          <td className="text-xs text-muted">{invoice.delivery.status === "sent" ? "Sent" : invoice.delivery.status === "queued" ? "Queued" : "Not sent"}</td>
          <td className="whitespace-nowrap text-xs">{dateOnly(invoice.created_at)}</td>
          <td><div className="flex justify-end gap-2"><Button variant="secondary" className="px-3 py-2" disabled={busy !== null} aria-label={`View ${invoice.number}`} onClick={() => void open(invoice)}><Eye className="size-4" /></Button>
            {canEdit && <Button className="px-3 py-2" disabled={busy !== null || invoice.expired} onClick={() => void open(invoice)}><Send className="size-3.5" />{invoice.delivery.status === "sent" ? "Resend" : "Send"}</Button>}</div></td>
        </tr>)}
      </DataTable>}
    </Card>}
    {(page > 0 || data?.has_more) && <div className="flex justify-between"><Button variant="secondary" disabled={!page || loading} onClick={() => setPage(value => value - 1)}>Previous</Button><Button variant="secondary" disabled={!data?.has_more || loading} onClick={() => setPage(value => value + 1)}>Next</Button></div>}

    {creating && <CreateInvoice onClose={() => setCreating(false)} onCreated={invoice => { setCreating(false); setPreview(invoice); reload(); }} />}
    {preview?.quote && <Modal title={preview.quote.payment_status === "paid" ? "Payment receipt" : "Invoice"} subtitle={preview.number} onClose={() => { if (!busy) setPreview(null); }}>
      <div className="space-y-4 text-sm text-navy">
        <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{preview.client_name}</p><p className="break-all text-xs text-muted">{preview.client_email}</p></div><Badge tone={preview.quote.payment_status === "paid" ? "success" : "warning"}>{payment(preview)}</Badge></div>
        <dl className="grid grid-cols-2 gap-3"><div><dt className="text-xs text-muted">Order</dt><dd>{preview.matter_name || "Order"}</dd></div><div><dt className="text-xs text-muted">Issued</dt><dd>{dateOnly(preview.created_at)}</dd></div></dl>
        <p className="whitespace-pre-wrap break-words">{preview.description}</p>
        <div className="flex justify-between border-t border-line pt-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{money(preview.quote.amount, preview.quote.currency)}</span></div>
        <p className="text-xs text-muted">{preview.quote.payment_status === "paid" ? "Paid in full" : preview.quote.payment_plan === "split" ? "50% before work starts; 50% when the transcript is ready." : "Full amount payable."}</p>
        {preview.quote.payment_status === "unpaid" && <p className="text-xs text-muted">Valid until {dateTime(preview.quote.expires_at)}</p>}
        {preview.delivery.sent_at && <p className="text-xs text-muted">Last emailed {dateTime(preview.delivery.sent_at)}</p>}
        {preview.delivery.status === "queued" && <p className="text-xs text-muted">Email queued{!preview.email_configured && " · delivery is not configured"}</p>}
        <InlineError message={failure} />{message && <p role="status" className="text-xs text-success-ink">{message}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><Link href={`/admin/orders/${preview.order_id}`} className="text-xs font-semibold text-violet hover:underline">Order details</Link>
          {canEdit && <Button disabled={busy !== null || preview.expired} onClick={() => void send(preview)}><Send className="size-4" />{busy ? "Queuing…" : preview.delivery.status === "sent" ? "Send again" : "Send to client"}</Button>}</div>
      </div>
    </Modal>}
  </div>;
}

function CreateInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (invoice: AdminInvoice) => void }) {
  const { data, error, loading, reload } = useResource(invoicesApi.options);
  const [clientId, setClientId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [plan, setPlan] = useState<"split" | "full">("split");
  const [days, setDays] = useState(14);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const orders = data?.orders.filter(order => order.client_id === clientId) ?? [];
  const order = orders.find(row => row.id === orderId);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!order) return;
    const payload = { client_id: clientId, order_id: orderId, current_quote_id: order.quote_id, amount, description: description.trim(), payment_plan: plan, valid_days: days };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(true); setFailure(null);
    try { onCreated(await invoicesApi.create({ ...payload, request_id: request.current.id })); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <Modal title="Create invoice" onClose={() => { if (!busy) onClose(); }}>
    {loading && !data ? <LoadingCard rows={3} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <form onSubmit={save} className="space-y-4 text-sm text-navy">
      <fieldset disabled={busy} className="space-y-3">
        <label className="block font-medium">Client<select required value={clientId} onChange={event => { setClientId(event.target.value); setOrderId(""); setAmount(""); setDescription(""); }} className={inputClass}><option value="">Select a client</option>{data.clients.map(client => <option key={client.id} value={client.id}>{client.name} · {client.email}</option>)}</select></label>
        <label className="block font-medium">Order<select required value={orderId} disabled={!clientId} onChange={event => {
          const selected = orders.find(row => row.id === event.target.value); setOrderId(event.target.value); setAmount(selected?.amount ?? ""); setDescription(selected?.matter_name || ""); setPlan(selected?.payment_plan ?? "split");
        }} className={inputClass}><option value="">{clientId && !orders.length ? "No orders ready for invoicing" : "Select an order"}</option>{orders.map(row => <option key={row.id} value={row.id}>{row.matter_name || "Order"}</option>)}</select></label>
        <label className="block font-medium">Description<textarea required minLength={3} maxLength={2000} rows={3} value={description} onChange={event => setDescription(event.target.value)} className={inputClass} /></label>
        <div className="grid grid-cols-2 gap-3"><label className="block font-medium">Total (USD)<input required type="number" min="0.01" max="1000000" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} className={inputClass} /></label>
          <label className="block font-medium">Valid for (days)<input required type="number" min={1} max={90} value={days} onChange={event => setDays(Number(event.target.value))} className={inputClass} /></label></div>
        <label className="block font-medium">Payment terms<select value={plan} onChange={event => setPlan(event.target.value as "split" | "full")} className={inputClass}><option value="split">50% before / 50% after</option><option value="full">Full payment</option></select></label>
        {!!order?.quote_id && <p className="text-xs text-muted">This replaces the order&apos;s unpaid invoice.</p>}
      </fieldset>
      <InlineError message={failure} />
      <div className="flex justify-end gap-3"><Button variant="secondary" type="button" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !order}>{busy ? "Creating…" : "Create invoice"}</Button></div>
    </form>}
  </Modal>;
}
