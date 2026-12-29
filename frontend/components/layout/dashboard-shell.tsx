"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import type { Role } from "./nav-config";

// This banner depends entirely on this browser's saved month. Render it only
// after hydration so it cannot change the server-rendered layout during hydration.
const SiteMonthBar = dynamic(() => import("./site-month-bar").then(module => module.SiteMonthBar), { ssr: false });

/**
 * Shared app shell for the Client, Worker and Admin dashboards.
 * Side panel (navy, collapsible on desktop, drawer on mobile) + top bar + content area.
 * Owned by Dev 1; reused by every role.
 */
export function DashboardShell({
  role,
  userName,
  canSwitchDashboards = false,
  dashboardAreas,
  children,
}: {
  role: Role;
  userName: string;
  /** Super admins can jump between the Admin, Worker and Client dashboards from the top bar. */
  canSwitchDashboards?: boolean;
  dashboardAreas?: Role[];
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Desktop (lg and up) collapses the side panel to icons; smaller screens open it as a drawer.
  const toggleNav = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setCollapsed((c) => !c);
    } else {
      setMobileOpen((o) => !o);
    }
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        />
      )}
      <Sidebar
        role={role}
        signedIn={userName.trim() !== ""}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onNavigate={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={role} userName={userName} canSwitchDashboards={canSwitchDashboards} dashboardAreas={dashboardAreas} onMenuClick={toggleNav} />
        <SiteMonthBar />
        <main className="min-w-0 flex-1 overflow-y-auto px-4 py-6 text-sm sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
