import type { Metadata } from "next";
import { ClientOrderDetails } from "@/features/client/order-details";

export const metadata: Metadata = { title: "Order Details" };

export default async function ClientOrderDetailPage({ params }: PageProps<"/client/orders/[id]">) {
  const { id } = await params;
  return <ClientOrderDetails orderId={id} />;
}
