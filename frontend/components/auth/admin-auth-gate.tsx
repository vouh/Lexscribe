"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { getPublicAuthSession } from "@/lib/api/client";

type GateState = { status: "loading" } | { status: "denied" } | { status: "allowed"; name: string };

/** Confirms the server-validated identity before rendering privileged admin UI. */
export function AdminAuthGate({ children }: { children: ReactNode }) {
  const isPreview = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEMO_AUTH === "true";
  const [state, setState] = useState<GateState>(() => isPreview
    ? { status: "allowed", name: "Local Preview Admin" }
    : { status: "loading" });

  useEffect(() => {
    let active = true;
    if (isPreview) return () => { active = false; };
    getPublicAuthSession().then((session) => {
      if (active) setState(session.role === "admin"
        ? { status: "allowed", name: session.display_name || session.email }
        : { status: "denied" });
    }).catch(() => { if (active) setState({ status: "denied" }); });
    return () => { active = false; };
  }, [isPreview]);

  if (state.status === "loading") return <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted" role="status">Checking your staff session…</div>;
  if (state.status === "denied") return <main className="relative grid min-h-dvh place-items-center bg-bg px-6 text-center">
    <div className="absolute top-5 right-6"><ThemeToggle /></div>
    <div><h1 className="font-display text-3xl font-bold text-navy">Admin access required</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">Sign in with an active admin account to open operations.</p>
      <Link href="/staff-login" className="mt-5 inline-flex min-h-11 items-center rounded-btn bg-[#2563eb] px-5 font-semibold text-white">Go to staff sign in</Link>
    </div>
  </main>;
  return <DashboardShell role="admin" userName={state.name}>{children}</DashboardShell>;
}
