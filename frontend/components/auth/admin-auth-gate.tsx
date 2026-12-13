"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import {
  displayNameFromEmail,
  getSessionEmail,
  setSessionEmail,
} from "@/lib/auth";
import { SplitLoginCard } from "./split-login-card";

/**
 * Demo login gate for /admin. Accepts any email and password for now and opens the Admin Dashboard.
 * TODO(auth): replace with Cognito/Auth0 session verification in proxy.ts.
 */
export function AdminAuthGate({ children }: { children: ReactNode }) {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setUserEmail(getSessionEmail("admin"));
    setChecked(true);
  }, []);

  if (!checked) {
    return <div className="min-h-dvh bg-bg" />;
  }

  if (!userEmail) {
    return (
      <div className="relative flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
        <div className="absolute top-5 right-6">
          <ThemeToggle />
        </div>
        <SplitLoginCard
          panelLabel="STAFF LOGIN"
          onSuccess={(email) => {
            setSessionEmail("admin", email);
            setUserEmail(email);
          }}
        />
      </div>
    );
  }

  return (
    <DashboardShell role="admin" userName={displayNameFromEmail(userEmail, "Admin User")}>
      {children}
    </DashboardShell>
  );
}
