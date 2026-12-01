import { DashboardShell } from "@/components/layout/dashboard-shell";
import { workerProfile } from "@/lib/mock/worker";

/*
 * Worker Dashboard (Transcriber / Proofreader / Certifier)
 * Owner: Dev 2 — Kibiru. The shell (DashboardShell) is shared and owned by Dev 1.
 * TODO(auth): resolve the signed-in worker from the session and guard the role in proxy.ts.
 */
export default function WorkerLayout({ children }: LayoutProps<"/">) {
  return (
    <DashboardShell role="worker" userName={workerProfile.name}>
      {children}
    </DashboardShell>
  );
}
