import type { Metadata } from "next";
import { DeliveriesView } from "@/app/(client)/client/_components/deliveries-view";

export const metadata: Metadata = { title: "Client Overview" };

// Owner: Dev 1 (Ndung'u). Design reference: docs/design/admin-dashboard-overview.png
export default function ClientOverviewPage() {
  return <DeliveriesView />;
}
