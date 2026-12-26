import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Admin Overview" };
export const instant = false;

// Owner: Dev 1 (Ndung'u). Design reference: docs/design/admin-dashboard-overview.png
export default function AdminOverviewPage() {
  return (
    <>
      <Card>
        <EmptyState
          icon={LayoutDashboard}
          title="Admin Dashboard not built yet"
          description="The shared shell, design tokens and UI primitives are ready in components/. See docs/ for the scope of this area."
        />
      </Card>
    </>
  );
}
