import { DashboardShell } from "@/components/layout/dashboard-shell";

// Admin Dashboard — Owner: Dev 1 (Ndung'u). TODO(auth): real user from session.
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <DashboardShell role="admin" userName="Demo User">
      {children}
    </DashboardShell>
  );
}
