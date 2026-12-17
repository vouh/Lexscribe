import type { Metadata } from "next";
import { ClientOverview } from "@/features/client/client-overview";

export const metadata: Metadata = { title: "Client Overview" };

export default function ClientOverviewPage() {
  return <ClientOverview />;
}
