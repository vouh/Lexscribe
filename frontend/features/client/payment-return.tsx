"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, LoaderCircle, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { ApiError, getClientOrderDetail, type ClientOrderDetailResponse } from "@/lib/api/client";
import { CheckoutButton } from "@/features/client/order-actions";
import { clientLoadError, formatMoney, statusTone } from "@/features/client/orders-table";
import { useClientRefresh } from "@/features/client/use-client-refresh";

export function ClientPaymentReturn({ orderId, result }: { orderId: string; result: "success" | "cancelled" }) {
  const [order, setOrder] = useState<ClientOrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try { setOrder(await getClientOrderDetail(orderId)); }
    catch (cause) {
      setError(cause instanceof ApiError && cause.status === 404
        ? "We could not load this order. Sign in with the account that placed it, then open the order again."
        : clientLoadError(cause));
    } finally { setLoading(false); }
  }, [orderId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useClientRefresh(refresh, 8_000);

  const paymentState = order?.payment.status.toLowerCase();
  const paymentSettled = order && !order.payment.next_payment && order.payment.balance_due_minor <= 0
    && ["paid", "fully_paid", "succeeded", "complete", "completed", "no_payment_due"].includes(paymentState ?? "");

  return <section className="mx-auto max-w-2xl px-6 py-12 lg:px-10">
    <Card>
      {loading ? <div className="flex items-center gap-3 py-6 text-sm text-muted"><LoaderCircle className="size-5 animate-spin" />Checking the payment status with the order service…</div> : <>
        {paymentSettled ? <CheckCircle2 className="size-8 text-green" /> : result === "cancelled" ? <Clock3 className="size-8 text-warning-ink" /> : <ShieldCheck className="size-8 text-violet" />}
        <p className="eyebrow mt-4">Payment update</p>
        <h1 className="mt-2 font-display text-3xl font-bold text-navy">{paymentSettled ? "Payment confirmed" : result === "cancelled" ? "Checkout was not completed" : "Confirming payment"}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{paymentSettled
          ? "The order service reports no payment balance due. Your order status will update from the verified payment event."
          : result === "cancelled"
            ? "No payment was confirmed. You can return to the order and retry if a payment is still due."
            : "The checkout provider returned you to LexScribe. The return link alone does not confirm payment; this page checks the order service."}</p>
        {error && <p role="alert" className="mt-5 rounded-lg border border-warning/30 bg-warning-tint px-4 py-3 text-sm leading-6 text-warning-ink">{error}</p>}
        {order && <div className="mt-5 rounded-xl border border-line bg-bg p-4"><CardTitle>Order {order.order_id}</CardTitle><div className="flex flex-wrap items-center justify-between gap-3"><Badge tone={statusTone(order.payment.status)}>{order.payment.status}</Badge><span className="text-sm tabular-nums text-navy">Balance {formatMoney(order.payment.balance_due_minor, order.currency)}</span></div>{order.payment.next_payment && <div className="mt-4"><CheckoutButton orderId={order.order_id} paymentPhase={formatMoney(order.payment.next_payment.amount_minor, order.payment.next_payment.currency)} /></div>}</div>}
        <div className="mt-6 flex flex-wrap gap-4 text-sm"><Link href={`/client/orders/${encodeURIComponent(orderId)}`} className="font-semibold text-violet hover:underline">View order details</Link><Link href="/client/invoices" className="font-semibold text-violet hover:underline">View invoices</Link></div>
      </>}
    </Card>
  </section>;
}
