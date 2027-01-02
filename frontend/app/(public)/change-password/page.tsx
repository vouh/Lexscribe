"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { publicApi } from "@/lib/api/public";
import type { SessionInfo } from "@/lib/auth/session";
import { signInError } from "@/components/auth/role-gate";

/** Forced after a temporary password, and open to anyone signed in from their profile. */
export default function ChangePasswordPage() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);

  useEffect(() => {
    publicApi
      .session()
      .then(setSession)
      .catch(() => router.replace("/login?next=/change-password"));
  }, [router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password === current) {
      setError("Choose a password that is different from the current one.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await publicApi.changePassword(current, password);
      const s = await publicApi.session();
      router.replace(s.home);
    } catch (err) {
      setError(signInError(err));
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return <main className="min-h-screen bg-bg" aria-busy="true" />;
  }

  const first = !!session.must_change_password;
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="ls-auth w-full max-w-md rounded-card border border-line bg-surface p-6 sm:p-8 shadow-card">
        <p className="eyebrow">LexScribe Solutions</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy">{first ? "Choose your password" : "Change your password"}</h1>
        <p className="mt-2 text-sm text-muted">
          {first ? "You signed in with a temporary password. Set one only you know before continuing." : "Enter your current password, then the new one."}
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <label className="ls-field">
            {first ? "Temporary password" : "Current password"}
            <input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="ls-field">
            New password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="ls-field">
            Confirm password
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          {error && <p role="alert" className="ls-error">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="ls-primary"
          >
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-muted">
          <Link href={first ? "/login" : session.home} className="font-semibold text-navy hover:underline">
            {first ? "Back to sign in" : "Back to dashboard"}
          </Link>
        </p>
      </div>
    </main>
  );
}
