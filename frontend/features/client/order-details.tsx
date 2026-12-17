"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Clock3, FileAudio2, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { ApiError, getClientOrderDetail, type ClientOrderDetailResponse } from "@/lib/api/client";
import { CheckoutButton, OrderDownloadButton, RevisionRequest } from "@/features/client/order-actions";
import { clientLoadError, formatDate, formatMoney, statusTone } from "@/features/client/orders-table";
import { useClientRefresh } from "@/features/client/use-client-refresh";

export function ClientOrderDetails({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<ClientOrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      setOrder(await getClientOrderDetail(orderId));
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 404
        ? "This order is unavailable or does not belong to your account."
        : clientLoadError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useClientRefresh(() => load(true));

  if (loading) return <div className="flex items-center gap-2 rounded-card border border-line bg-white p-8 text-sm text-muted"><RefreshCw className="size-4 animate-spin" />Loading order details…</div>;

  if (!order) return (
    <div>
      <BackLink />
      <div role="alert" className="rounded-card border border-warning/30 bg-warning-tint p-5 text-sm leading-6 text-warning-ink">
        {error || "Order details could not be loaded."}
        <button type="button" onClick={() => void load(true)} className="ml-2 font-semibold underline">Try again</button>
      </div>
    </div>
  );

  const orderDate = formatDate(order.created_at);

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <BackLink />
        <button type="button" onClick={() => void load(true)} disabled={refreshing} className="inline-flex min-h-9 items-center gap-2 rounded-btn border border-line px-3 py-2 text-xs font-semibold text-navy hover:bg-bg disabled:opacity-50">
          <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh status
        </button>
      </div>
      <PageHeader eyebrow={`Order ${order.order_id}`} title={order.matter_name} description={`${order.proceeding} · Opened ${orderDate}`} action={<Badge tone={statusTone(order.status)}>{order.status_label}</Badge>} />
      {error && <div role="status" className="mb-5 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm text-warning-ink">{error}</div>}

      <div className="grid gap-6 xl:grid-cols-[1fr_330px]">
        <div className="space-y-6">
          <Card>
            <CardTitle>Order progress</CardTitle>
            {order.timeline.length > 0 ? (
              <ol className="relative ml-3 border-l border-line pl-7">
                {order.timeline.map((item, index) => (
                  <li key={`${item.status}-${item.changed_at}-${index}`} className="relative pb-7 last:pb-0">
                    <span className={`absolute -left-[35px] top-0.5 grid size-4 place-items-center rounded-full border-2 ${item.current ? "border-violet bg-white ring-4 ring-violet/10" : item.changed_at ? "border-success bg-success text-white" : "border-line bg-white"}`}>
                      {!item.current && item.changed_at && <Check className="size-2.5" />}
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`text-sm font-bold ${item.current ? "text-violet" : "text-navy"}`}>{item.label}</p>
                      <span className="text-xs text-muted">{formatDate(item.changed_at)}</span>
                    </div>
                    {item.current && <p className="mt-1 text-sm text-muted">This is the latest status reported by the order service.</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-muted">No status history is available yet.</p>}
          </Card>

          <Card>
            <CardTitle>Recording files</CardTitle>
            {order.media_files.length > 0 ? (
              <ul className="divide-y divide-line">
                {order.media_files.map((media) => (
                  <li key={media.media_id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3"><FileAudio2 className="size-4 text-violet" /><span className="text-sm font-mono text-navy">{media.media_id}</span></div>
                    <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-pill border border-line px-2.5 py-1">Upload: {media.upload_status}</span><span className="rounded-pill border border-line px-2.5 py-1">Scan: {media.scan_status}</span></div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No media files are attached to this order.</p>}
          </Card>

          <Card>
            <CardTitle>Delivery files</CardTitle>
            {order.deliverables.length > 0 ? (
              <ul className="divide-y divide-line">
                {order.deliverables.map((deliverable) => (
                  <li key={deliverable.deliverable_id} className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="size-4 shrink-0 text-violet" />
                      <div className="min-w-0"><p className="truncate text-sm font-semibold text-navy">{deliverable.name}</p><p className="mt-1 text-xs text-muted">{deliverable.format} · {deliverable.approved ? "Approved" : "Awaiting approval"}</p></div>
                    </div>
                    {deliverable.available && deliverable.approved
                      ? <OrderDownloadButton orderId={order.order_id} deliverableId={deliverable.deliverable_id} />
                      : <Badge tone="warning">Not available</Badge>}
                  </li>
                ))}
              </ul>
            ) : <div className="flex items-center gap-3 rounded-xl bg-bg p-4"><Clock3 className="size-5 text-muted" /><p className="text-sm text-muted">Approved delivery files will appear here when the service releases them.</p></div>}
          </Card>

          <Card>
            <CardTitle>Questions or revisions</CardTitle>
            <p className="mb-4 text-sm leading-6 text-muted">Revision requests are available when the order service enables them for this order.</p>
            <RevisionRequest orderId={order.order_id} allowed={order.revision_allowed} />
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardTitle>Order details</CardTitle>
            <dl className="space-y-3 text-sm">
              <Detail label="Order reference" value={order.order_id} />
              <Detail label="Transcript" value={`${order.transcript_type} · ${order.certification}`} />
              <Detail label="Proceeding" value={order.proceeding} />
              <Detail label="Due date" value={formatDate(order.due_at)} />
              <Detail label="Created" value={orderDate} />
            </dl>
          </Card>
          <Card>
            <CardTitle>Payment</CardTitle>
            <div className="flex items-center justify-between"><span className="text-sm text-muted">Order total</span><span className="font-display text-xl font-bold tabular-nums text-navy">{formatMoney(order.total_amount_minor, order.currency)}</span></div>
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3"><span className="text-sm text-muted">Status</span><Badge tone={statusTone(order.payment.status)}>{order.payment.status}</Badge></div>
            <div className="mt-2 flex items-center justify-between"><span className="text-sm text-muted">Paid</span><span className="text-sm font-semibold tabular-nums text-navy">{formatMoney(order.payment.paid_amount_minor, order.currency)}</span></div>
            <div className="mt-1 flex items-center justify-between"><span className="text-sm text-muted">Balance</span><span className="text-sm font-semibold tabular-nums text-navy">{formatMoney(order.payment.balance_due_minor, order.currency)}</span></div>
            {order.payment.next_payment && <div className="mt-4"><CheckoutButton orderId={order.order_id} paymentPhase={formatMoney(order.payment.next_payment.amount_minor, order.payment.next_payment.currency)} /></div>}
            <Link href="/client/invoices" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-violet hover:underline">View invoices <FileText className="size-4" /></Link>
          </Card>
          <div className="rounded-card border border-line bg-white p-5"><ShieldCheck className="size-6 text-violet" /><h3 className="mt-3 font-display text-lg font-bold text-navy">Confidential handling</h3><p className="mt-2 text-sm leading-6 text-muted">Download links are requested from the service and only shown for approved, available deliverables.</p></div>
        </aside>
      </div>
    </>
  );
}

function BackLink() {
  return <Link href="/client/orders" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-navy"><ArrowLeft className="size-4" /> Back to orders</Link>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-semibold text-navy">{value}</dd></div>;
}
