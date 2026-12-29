"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { publicApi } from "@/lib/api/public";
import { canAccessArea, safeNext, type AppRole, type SessionInfo } from "@/lib/auth/session";
import { SignInFailure } from "./role-gate";
import { SplitLoginCard } from "./split-login-card";

/** Where to go after sign-in: force password change first, then `next` or role home. */
export function destination(session: SessionInfo, next: string | null): string {
  if (session.must_change_password) return "/change-password";
  const target = safeNext(next);
  const area = target?.split("/")[1] as AppRole | undefined;
  if (target && area && ["admin", "worker", "client"].includes(area) && canAccessArea(session, area)) return target;
  return session.home;
}

/**
 * Shared sign-in for every role. No "Create account" here — staff are created by an admin
 * on Users & Roles (invite link); public self-signup is only on the Client Portal modal.
 */
export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const justSignedOut = params.get("signedout") === "1";
  const target = useRef<string | null>(null);

  // Already signed in: skip the form (but not straight after signing out, while the logout call finishes).
  useEffect(() => {
    if (justSignedOut) return;
    publicApi
      .session()
      .then((s) => router.replace(destination(s, next)))
      .catch(() => {});
  }, [justSignedOut, next, router]);

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
      <div className="absolute top-5 right-6">
        <ThemeToggle />
      </div>
      <SplitLoginCard
        variant="side"
        panelLabel="STAFF LOGIN"
        onSignIn={async (email, password, code) => {
          try {
            target.current = destination(await publicApi.login(email, password, code), next);
          } catch (err) {
            throw new SignInFailure(err);
          }
        }}
        onSuccess={() => router.replace(target.current ?? "/")}
      />
    </div>
  );
}
