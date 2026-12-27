import { WorkerShell } from "@/app/(worker)/_components/worker-shell";

/*
 * Worker Dashboard (Transcriber / Proofreader / Certifier)
 * Owner: Dev 2 — Kibiru. The shell (DashboardShell) is shared and owned by Dev 1.
 * The backend enforces worker role, MFA and assignment scope on every request.
 * TODO(auth): guard the role in proxy.ts once the identity provider session is wired.
 */
export default function WorkerLayout({ children }: LayoutProps<"/">) {
  return <WorkerShell>{children}</WorkerShell>;
}
