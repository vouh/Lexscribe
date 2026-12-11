"use client";

import { Suspense, useState, type ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import type { Role } from "./nav-config";

/**
 * Shared app shell for the Client, Worker and Admin dashboards.
 * Side panel (navy, collapsible on desktop, drawer on mobile) + top bar + content area.
 * Owned by Dev 1; reused by every role.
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
      <Suspense fallback={<aside aria-hidden className="hidden w-64 shrink-0 bg-navy lg:flex" />}>
        <Sidebar
          role={role}
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          onNavigate={() => setMobileOpen(false)}
        />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<header aria-hidden className="h-[72px] shrink-0 border-b border-line bg-surface/80" />}>
          <Topbar role={role} userName={userName} onMenuClick={toggleNav} />
        </Suspense>
        <main className="flex-1 overflow-y-auto px-4 py-6 text-sm sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
