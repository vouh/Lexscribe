"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { publicApi } from "@/lib/api/public";
import { signInError } from "@/components/auth/role-gate";

/** Forced after admin invite / temporary password (WAP first-login password change). */
export default function ChangePasswordPage() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    publicApi
      .session()
      .then((s) => {
        if (!s.must_change_password) router.replace(s.home);
        else setReady(true);
      })
      .catch(() => router.replace("/login?next=/change-password"));
  }, [router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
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

  if (!ready) {
    return <main className="min-h-screen bg-bg" aria-busy="true" />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md rounded-card border border-line bg-surface p-8 shadow-card">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">LexScribe Solutions</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy">Choose your password</h1>
        <p className="mt-2 text-sm text-muted">
          An admin created your account. Set a password only you know before continuing.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-navy">Temporary / current password</span>
            <input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="w-full rounded-btn border border-line px-3 py-2"
              autoComplete="current-password"
              required
            />
            <span className="mt-1 block text-[11px] text-muted">
              If you used the invite link instead, open that link — you do not need this page.
            </span>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-navy">New password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-btn border border-line px-3 py-2"
              autoComplete="new-password"
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-navy">Confirm password</span>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-btn border border-line px-3 py-2"
              autoComplete="new-password"
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white disabled:opacity-60"
          >
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-muted">
          <Link href="/login" className="font-semibold text-navy hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
