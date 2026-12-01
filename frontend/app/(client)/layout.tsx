import { DashboardShell } from "@/components/layout/dashboard-shell";

// Client Dashboard — Owner: Dev 1 (Ndung'u). TODO(auth): real user from session.
export default function ClientLayout({ children }: LayoutProps<"/">) {
  return (
    <DashboardShell role="client" userName="Demo User">
      {children}
    </DashboardShell>
  );
}
