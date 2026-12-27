import type { Metadata } from "next";
import { DeliveriesView } from "../_components/deliveries-view";

export const metadata: Metadata = { title: "Delivered Transcripts" };

export default function DeliveredTranscriptsPage() {
  return <DeliveriesView />;
}
