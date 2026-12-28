"use client";

import { useParams } from "next/navigation";
import { OrderDetail } from "../../_components/order-detail";

export default function TranscriptPage() {
  const { orderId } = useParams<{ orderId: string }>();
  return <OrderDetail orderId={orderId} delivered />;
}
