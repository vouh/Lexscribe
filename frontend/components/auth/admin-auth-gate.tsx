"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SplitLoginCard } from "./split-login-card";

const STORAGE_KEY = "lexscribe-admin-session";

/**
 * Demo login gate for /admin. Accepts any email and password for now and opens the Admin Dashboard.
 * TODO(auth): replace with Cognito/Auth0 session verification in proxy.ts.
 */
export function AdminAuthGate({ children }: { children: ReactNode }) {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    try {
      setUserEmail(sessionStorage.getItem(STORAGE_KEY));
    } catch {
      setUserEmail(null);
    }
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
            try {
              sessionStorage.setItem(STORAGE_KEY, email);
            } catch {
              // ignore storage errors
            }
            setUserEmail(email);
          }}
        />
      </div>
    );
  }

  const displayName = userEmail.split("@")[0] || "Admin User";

  return (
    <DashboardShell role="admin" userName={displayName}>
      {children}
    </DashboardShell>
  );
}
