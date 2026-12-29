"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Download, Pencil, Receipt, Send } from "lucide-react";
import { LocalDocument } from "@/components/documents/document-viewer";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { Badge, Button, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { invoicesApi, type AdminInvoice } from "@/lib/api/invoices";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";
import { dateOnly, dateTime, money } from "@/lib/order-labels";
import { InvoiceStudio } from "./invoice-studio";
import { billingStatus, documentLabel } from "@/lib/billing";

/** The invoice for one order: see it and send it, or write one if there is none. */
export function OrderInvoice({ orderId, onClose, onChanged }: { orderId: string; onClose: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = useResource(() => invoicesApi.forOrder(orderId), [orderId]);
  const canEdit = useCan()("finance.edit");
  const pathname = usePathname();
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const writing = !!data && canEdit && data.can_replace && (editing || !data.invoice);
  return <DashboardModal wide title={!data ? "Billing document" : !data.invoice ? "New quotation" : writing ? "Edit quotation" : documentLabel(data.invoice.quote)} onClose={onClose}>
    {loading && !data ? <LoadingCard rows={6} /> : error || !data ? <ErrorCard error={error} onRetry={reload} />
      : writing ? <InvoiceStudio orderId={orderId} order={data} onCancel={() => (data.invoice ? setEditing(false) : onClose())}
          onSaved={(_, failed) => { setEditing(false); setProblem(failed ?? null); reload(); onChanged(); }} />
        : data.invoice ? <InvoiceView key={data.invoice.id} invoice={data.invoice} problem={problem} link={!pathname.startsWith("/admin/orders/")} onEdit={canEdit && data.can_replace ? () => { setProblem(null); setEditing(true); } : undefined} onChanged={() => { reload(); onChanged(); }} />
          : <EmptyState icon={Receipt} title="No invoice yet" description="" />}
  </DashboardModal>;
}

function InvoiceView({ invoice, problem, link, onEdit, onChanged }: { invoice: AdminInvoice; problem: string | null; link: boolean; onEdit?: () => void; onChanged: () => void }) {
  const canEdit = useCan()("finance.edit");
  const { quote, delivery } = invoice;
  const { data: file, error, loading: fileLoading } = useResource(() => invoicesApi.file(invoice), [invoice.id, quote.payment_status, quote.accepted_at ?? ""]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(problem);
  const request = useRef<string | null>(null);
  async function send() {
    setBusy(true); setFailure(null);
    request.current ??= crypto.randomUUID();
    try { await invoicesApi.send(invoice.id, request.current); request.current = null; onChanged(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  const sent = delivery.status !== "not_sent";
  const facts: [string, string][] = [
    ["Client", invoice.client_name], ["Total", money(quote.amount, quote.currency)], ["Issued", dateOnly(invoice.created_at)],
    ["Sent", delivery.sent_at ? dateTime(delivery.sent_at) : sent ? (invoice.email_configured ? "On its way" : "In their account") : "Not sent"],
  ];
  return <div className="grid gap-5 text-sm text-navy lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={quote.payment_status === "paid" ? "success" : invoice.expired ? "error" : "warning"}>{billingStatus(quote)}</Badge><span className="break-all text-xs text-muted">{invoice.number}</span></div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-1">{facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold break-words tabular-nums">{value}</dd></div>)}</dl>
      <InlineError message={failure} />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        {canEdit && <Button disabled={busy || invoice.expired} onClick={() => void send()}><Send className="size-4" aria-hidden />{busy ? "Sending…" : sent ? "Send again" : "Send to client"}</Button>}
        {onEdit && <Button variant="secondary" disabled={busy} onClick={onEdit}><Pencil className="size-4" aria-hidden />Edit</Button>}
        {link && <Link href={`/admin/orders/${invoice.order_id}`} className="inline-flex items-center justify-center rounded-btn border border-line px-4 py-2 font-semibold hover:bg-cream">Order details</Link>}
        <Button variant="secondary" onClick={() => invoicesApi.download(invoice).catch((cause) => setFailure(errorMessage(cause)))}><Download className="size-4" aria-hidden />PDF</Button>
      </div>
    </div>
    {file && !fileLoading ? <LocalDocument file={file} tall /> : error ? <ErrorCard error={error} /> : <LoadingCard rows={8} />}
  </div>;
}
