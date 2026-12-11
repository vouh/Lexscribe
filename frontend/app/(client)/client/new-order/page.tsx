import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { OrderIntakeWizard } from "@/features/intake/order-intake-wizard";

export const metadata: Metadata = { title: "Start an Order" };

export default function NewOrderPage() {
  return <><PageHeader eyebrow="Client Dashboard" title="Start an order" description="Share the matter, transcript, and delivery details so we can prepare the right workflow." /><OrderIntakeWizard /></>;
}
