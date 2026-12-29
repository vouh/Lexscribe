"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useFinancePeriod } from "./finance-period";

import { useState } from "react";
import { Eye, LayoutTemplate, Plus, Receipt, Send } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { invoicesApi, type AdminInvoice } from "@/lib/api/invoices";
import { OrderInvoice } from "@/components/invoices/order-invoice";
import { TemplateManager } from "@/components/invoices/template-manager";
import { dateOnly, money } from "@/lib/order-labels";
import { billingStatus } from "@/lib/billing";

const payment = (invoice: AdminInvoice) => billingStatus(invoice.quote);

export function InvoicesView() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const { query: period } = useFinancePeriod();
  const [paging, setPaging] = useState({ period, page: 0 });
  const page = paging.period === period ? paging.page : 0;
  const setPage = (next: number | ((value: number) => number)) => setPaging({ period, page: typeof next === "function" ? next(page) : next });
  const [creating, setCreating] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [designing, setDesigning] = useState(false);
  const canEdit = useCan()("finance.edit");
  const { data, error, loading, reload } = useResource(() => invoicesApi.list(search, status, page, period), [search, status, page, period]);
  const invoices = data?.items.filter(invoice => invoice.quote != null) ?? [];

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <FloatingSearch value={search} onChange={value => { setSearch(value); setPage(0); }} label="Search invoices" placeholder="Client, order or billing code" />
      <select aria-label="Invoice payment status" value={status} onChange={event => { setStatus(event.target.value); setPage(0); }} className={`${inputClass} w-auto`}>
        <option value="all">All statuses</option><option value="unpaid">Unpaid</option><option value="deposit_paid">Deposit paid</option><option value="secured">Secured</option><option value="paid">Paid</option><option value="refunded">Refunded</option>
      </select>
      <Button variant="secondary" onClick={() => setDesigning(true)}><LayoutTemplate className="size-4" />Templates</Button>
      {canEdit && <Button onClick={() => setCreating(true)}><Plus className="size-4" />Create quotation</Button>}
    </div>
    {loading && !data ? <LoadingCard rows={5} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <Card>
      {!invoices.length ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><Receipt className="size-4" />No invoices found.</div> : <DataTable headers={["Invoice / order", "Client", "Total", "Payment", "Email", "Date", ""]} minWidth={950}>
        {invoices.map(invoice => <tr key={invoice.id}>
          <td><span className="block max-w-64 truncate font-semibold" title={invoice.matter_name}>{invoice.matter_name || "Order"}</span><span className="text-[11px] text-muted">{invoice.number}</span></td>
          <td><span className="block">{invoice.client_name}</span><span className="text-[11px] text-muted">{invoice.client_email}</span></td>
          <td className="whitespace-nowrap font-semibold tabular-nums">{money(invoice.quote.amount, invoice.quote.currency)}</td>
          <td><Badge tone={invoice.quote.payment_status === "paid" ? "success" : "warning"}>{payment(invoice)}</Badge></td>
          <td className="text-xs text-muted">{invoice.delivery.status === "sent" ? "Sent" : invoice.delivery.status === "queued" ? "Queued" : "Not sent"}</td>
          <td className="whitespace-nowrap text-xs">{dateOnly(invoice.created_at)}</td>
          <td><div className="flex justify-end gap-2"><Button variant="secondary" className="px-3 py-2" aria-label={`View ${invoice.number}`} onClick={() => setWriting(invoice.order_id)}><Eye className="size-4" /></Button>
            {canEdit && <Button className="px-3 py-2" disabled={invoice.expired} onClick={() => setWriting(invoice.order_id)}><Send className="size-3.5" />{invoice.delivery.status === "sent" ? "Resend" : "Send"}</Button>}</div></td>
        </tr>)}
      </DataTable>}
    </Card>}
    {(page > 0 || data?.has_more) && <div className="flex justify-between"><Button variant="secondary" disabled={!page || loading} onClick={() => setPage(value => value - 1)}>Previous</Button><Button variant="secondary" disabled={!data?.has_more || loading} onClick={() => setPage(value => value + 1)}>Next</Button></div>}

    {creating && <ChooseOrder onClose={() => setCreating(false)} onChosen={id => { setCreating(false); setWriting(id); }} />}
    {writing && <OrderInvoice orderId={writing} onClose={() => setWriting(null)} onChanged={reload} />}
    {designing && <TemplateManager onClose={() => setDesigning(false)} />}
  </div>;
}

/** Pick whose order the invoice is for. It is then written beside a live preview. */
function ChooseOrder({ onClose, onChosen }: { onClose: () => void; onChosen: (orderId: string) => void }) {
  const { data, error, loading, reload } = useResource(invoicesApi.options);
  const [clientId, setClientId] = useState("");
  const [orderId, setOrderId] = useState("");
  const orders = data?.orders.filter(order => order.client_id === clientId) ?? [];
  return <Modal title="Create quotation" onClose={onClose}>
    {loading && !data ? <LoadingCard rows={3} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <form onSubmit={event => { event.preventDefault(); onChosen(orderId); }} className="space-y-4 text-sm text-navy">
      <label className="block font-medium">Client<select required value={clientId} onChange={event => { setClientId(event.target.value); setOrderId(""); }} className={inputClass}><option value="">Select a client</option>{data.clients.map(client => <option key={client.id} value={client.id}>{client.name} · {client.email}</option>)}</select></label>
      <label className="block font-medium">Order<select required value={orderId} disabled={!clientId} onChange={event => setOrderId(event.target.value)} className={inputClass}><option value="">{clientId && !orders.length ? "No orders ready for invoicing" : "Select an order"}</option>{orders.map(row => <option key={row.id} value={row.id}>{row.matter_name || "Order"}</option>)}</select></label>
      <div className="flex justify-end gap-3"><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!orderId}>Continue</Button></div>
    </form>}
  </Modal>;
}
