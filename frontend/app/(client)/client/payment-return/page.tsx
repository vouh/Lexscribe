import type { Metadata } from "next";
import { ClientPaymentReturn } from "@/features/client/payment-return";

export const metadata: Metadata = { title: "Payment Status", robots: { index: false, follow: false } };

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const orderId = typeof params.order_id === "string" ? params.order_id : "";
  const result = params.result === "cancelled" ? "cancelled" : "success";
  return <><div className="mb-2"><h1 className="font-display text-2xl font-bold text-navy">Payment status</h1><p className="mt-1 text-sm text-muted">We verify payment with the order service before updating your account.</p></div>{orderId ? <ClientPaymentReturn orderId={orderId} result={result} /> : <p role="alert" className="rounded-card border border-warning/30 bg-warning-tint p-5 text-sm text-warning-ink">The checkout return did not include an order reference. Open your orders to check payment status.</p>}</>;
}
