import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Client Overview" };

// Owner: Dev 1 (Ndung'u). Design reference: docs/design/admin-dashboard-overview.png
export default function ClientOverviewPage() {
  return (
    <>
      <PageHeader eyebrow="Client Dashboard" title="Overview" description="Scaffold placeholder. Dev 1 builds this area." />
      <Card>
        <EmptyState
          icon={LayoutDashboard}
          title="Client Dashboard not built yet"
          description="The shared shell, design tokens and UI primitives are ready in components/. See docs/ for the scope of this area."
        />
      </Card>
    </>
  );
}
