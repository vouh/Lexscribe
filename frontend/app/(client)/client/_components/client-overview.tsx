"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { productionApi, type Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateOnly, money, stageInfo } from "@/lib/order-labels";
import { TrackButton } from "./order-progress";

/** Money is owed and the server would accept a payment now. */
export function canPay(order: Order): boolean {
  if (!order.quote?.next_payment?.payable) return false;
  // Files only hold up a payment before the work starts.
  if (order.stage === "awaiting_payment" || !["order_received", "intake_review"].includes(order.status)) return true;
  const files = order.media.filter((file) => file.kind === "original" || file.kind === "source_transcript");
  const filesReady = !order.commercial_gate_required || (files.length > 0 && files.every((file) => file.scan_status === "clean"));
  return filesReady;
}

/** Our work is done: the order is listed under Delivered Transcripts, paid or not, and no longer under My Orders. */
export const isDelivered = (order: Order) => ["awaiting_payment", "finalised"].includes(order.stage);

/** What the client has to do next on an order, or null when it is with us. */
export function nextAction(order: Order): string | null {
  if (order.stage === "awaiting_payment") return "Pay your invoice";
  if (!["order_received", "intake_review"].includes(order.status) || !["pending", "review"].includes(order.stage)) return null;
  const recordings = order.media.filter((m) => m.kind === "original" || m.kind === "source_transcript");
  if (!recordings.length) return "Upload your files";
  if (order.media.some((m) => m.scan_status === "infected")) return "Replace a rejected file";
  if (order.media.some((m) => m.scan_status === "pending")) return "Finish checking your files";
  if (order.quote && !order.quote.accepted_at && order.quote.payment_status === "unpaid") return order.quote.expired ? "Request a new quotation" : "Review your quotation";
  if (order.quote?.next_payment?.payable) return "Pay to start your order";
  return null;
}

export const primaryButton = "inline-flex items-center justify-center rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent shadow-sm hover:bg-amber-hover";



export function ClientOverview() {
  const { data, error, loading, reload } = useResource(productionApi.orders);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const actions = data.map((order) => ({ order, action: nextAction(order) })).filter((x) => x.action);
  const moving = (o: Order) => o.stage !== "pending" && !isDelivered(o);

  if (data.length === 0)
    return (
      <Card>
        <EmptyState icon={FileText} title="Place your first order" description=""
          action={<div className="flex flex-wrap justify-center gap-3"><Link href="/client/orders?new=1" className={primaryButton}>New order</Link></div>} />
      </Card>
    );
  const cards = [
    { label: "Pending", value: actions.length, ...(actions.length ? { button: "Review now", href: "#waiting" } : { button: "New order", href: "/client/orders?new=1" }) },
    { label: "In progress", value: data.filter(moving).length, button: "Track orders", href: "/client/orders?stage=active" },
    { label: "Finalised", value: data.filter((o) => o.stage === "finalised").length, button: "View transcripts", href: "/client/transcripts" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map(({ label, value, button, href }) => (
          <Card key={label} className="dashboard-stat-card space-y-2 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-muted">{label}</p>
              <p className="font-display text-2xl font-bold leading-none text-navy tabular-nums">{value}</p>
            </div>
            <Link href={href} className="inline-flex items-center justify-center rounded-btn bg-navy px-3 py-1.5 text-xs font-semibold text-on-navy hover:bg-navy/90">{button}</Link>
          </Card>
        ))}
      </div>

      {actions.length > 0 && (
        <Card id="waiting" className="scroll-mt-24">
          <CardTitle>Pending</CardTitle>
          <ul className="divide-y divide-line-neutral">
            {actions.map(({ order, action }) => (
              <li key={order.id}><Link href={`/client/${isDelivered(order) ? "transcripts" : "orders"}/${order.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:underline">
                <span className="text-navy"><strong>{action}</strong><span className="block text-xs text-muted">{order.matter_name}</span></span>
                {order.quote && <span className="text-navy tabular-nums">{money(order.quote.amount, order.quote.currency)}</span>}
              </Link></li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle action={<Link href="/client/orders" className="text-sm font-semibold text-violet">My orders</Link>}>Recent orders</CardTitle>
        <OrderList orders={data.slice(0, 5)} />
      </Card>
    </div>
  );
}

/** `delivered` is the Delivered Transcripts list: nothing left to track, and unpaid orders say so. */
export function OrderList({ orders, delivered = false }: { orders: Order[]; delivered?: boolean }) {
  const statusOf = (order: Order) => delivered && canPay(order) ? { ...stageInfo(order.stage), label: "Pending payment" } : stageInfo(order.stage);
  const hrefOf = (order: Order) => `/client/${delivered || isDelivered(order) ? "transcripts" : "orders"}/${order.id}`;
  return (
    <>
    {/* On phones the table would push Track and Details off the screen. */}
    <ul className="divide-y divide-line-neutral sm:hidden">
      {orders.map((order) => {
        const status = statusOf(order);
        return (
          <li key={order.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-sm text-navy"><span className="block font-semibold break-words">{order.matter_name || "Order"}</span><span className="text-xs text-muted">{dateOnly(order.created_at)}</span></span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            <div className={delivered ? "grid" : "grid grid-cols-2 gap-2"}>
              {!delivered && <TrackButton order={order} className="py-2.5" />}
              <Link href={hrefOf(order)} aria-label={`Details for ${order.matter_name || "Order"}`}
                className="inline-flex items-center justify-center rounded-btn border border-line px-3 py-2.5 text-xs font-semibold text-navy hover:bg-cream">Details</Link>
            </div>
          </li>
        );
      })}
    </ul>
    <div className="hidden sm:block">
    <DataTable headers={["Order", "Date", "Status", "Files", ""]} minWidth={700}>
      {orders.map((order) => {
        const status = statusOf(order);
        const scan = !order.media.length ? null
          : order.media.some((file) => file.scan_status === "infected") ? { label: "Rejected", tone: "error" as const }
          : order.media.every((file) => file.scan_status === "clean") ? { label: "Checked", tone: "success" as const }
          : { label: "Checking", tone: "warning" as const };
        return (
          <tr key={order.id}>
            <td className="max-w-sm">
              <span className="block break-words font-semibold">{order.matter_name || "Order"}</span>
              
            </td>
            <td className="whitespace-nowrap text-xs text-muted">{dateOnly(order.created_at)}</td>
            <td><Badge tone={status.tone}>{status.label}</Badge></td>
            <td>{scan ? <span className="flex items-center gap-2"><span className="text-xs text-muted">{order.media.length}</span><Badge tone={scan.tone}>{scan.label}</Badge></span> : <span className="text-xs text-muted">No files</span>}</td>
            <td>
              <span className="flex justify-end gap-2">
              {!delivered && <TrackButton order={order} />}
              <Link href={hrefOf(order)} aria-label={`Details for ${order.matter_name || "Order"}`}
                className="inline-flex rounded-btn border border-line px-3 py-1.5 text-xs font-semibold text-navy hover:bg-cream">Details</Link>
              </span>
            </td>
          </tr>
        );
      })}
    </DataTable>
    </div>
    </>
  );
}
