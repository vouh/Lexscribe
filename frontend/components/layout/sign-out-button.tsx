"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { signOutPublicSession } from "@/lib/api/client";

export function SignOutButton({ role, className, children, onNavigate }: {
  role: "client" | "worker" | "admin";
  className: string;
  children: ReactNode;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    try { await signOutPublicSession(); } catch { /* Clear local navigation even if the session already expired. */ }
    onNavigate?.();
    router.replace(role === "client" ? "/login" : "/staff-login");
    router.refresh();
  }
  return <button type="button" onClick={signOut} disabled={busy} className={`${className} disabled:opacity-60`}>
    {children}
  </button>;
}
