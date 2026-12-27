import type { Metadata } from "next";
import { ClientOverview } from "./_components/client-overview";
import { DeliveriesView } from "./_components/deliveries-view";

export const metadata: Metadata = { title: "Client Overview" };

export default function ClientOverviewPage() {
  return (
    <div className="space-y-8">
      <ClientOverview />
      <DeliveriesView />
    </div>
  );
}
