import type { ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import type { Role } from "./nav-config";

/**
 * Shared app shell for the Client, Worker and Admin dashboards
 * (navy sidebar + top bar + warm content area). Owned by Dev 1; reused by every role.
 */
export function DashboardShell({
  role,
  userName,
  children,
}: {
  role: Role;
  userName: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={role} userName={userName} />
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
