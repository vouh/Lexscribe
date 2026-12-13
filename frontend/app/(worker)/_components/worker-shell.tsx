"use client";

import type { ReactNode } from "react";
import { SplitLoginCard } from "@/components/auth/split-login-card";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ApiError } from "@/lib/api/client";
import { errorMessage, workerApi } from "@/lib/api/worker";
import { publicApi } from "@/lib/api/public";
import { useResource } from "@/lib/api/use-resource";

/**
 * Worker Dashboard shell. Loads the signed-in worker from /worker/profile; when there is no session
 * (401) it shows the sign-in card, which sets the session cookie through POST /public/login.
 */
export function WorkerShell({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useResource(() => workerApi.profile());

  if (loading && !data) return <div className="min-h-dvh bg-bg" aria-busy="true" />;

  if (error instanceof ApiError && error.status === 401) {
    return (
      <div className="relative flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
        <div className="absolute top-5 right-6">
          <ThemeToggle />
        </div>
        <SplitLoginCard
          panelLabel="WORKER LOGIN"
          onSignIn={async (email, password) => {
            try {
              await publicApi.login(email, password);
            } catch (err) {
              throw new Error(errorMessage(err));
            }
          }}
          onSuccess={() => reload()}
        />
      </div>
    );
  }

  return (
    <DashboardShell role="worker" userName={data?.full_name ?? ""}>
      {children}
    </DashboardShell>
  );
}
