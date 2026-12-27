"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { publicApi } from "@/lib/api/public";

export default function ResetPasswordPage() {
  const { token, invite } = useMemo(() => {
    if (typeof window === "undefined") return { token: "", invite: "" };
    const q = new URLSearchParams(window.location.search);
    return { token: q.get("token") ?? "", invite: q.get("invite") ?? "" };
  }, []);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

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
    if (!token && !invite) {
      setError("This setup link is missing a token. Ask your admin to resend the invite.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await publicApi.passwordReset(token, password, invite || undefined);
      if (!res.ok) {
        setError(res.detail || "Reset failed. Request a new link.");
        return;
      }
      setDone(true);
    } catch {
      setError("Could not reset password. Try again or request a new link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md rounded-card border border-line bg-surface p-8 shadow-card">
        <p className="eyebrow">LexScribe Solutions</p>
        <h1 className="font-display text-2xl font-bold text-navy">
          {invite ? "Finish setting up your account" : "Choose a new password"}
        </h1>
        {done ? (
          <div className="mt-6 space-y-4 text-sm text-navy-soft">
            <p>Your password has been updated. You can sign in with the new password.</p>
            <Link href="/login" className="inline-flex font-semibold text-navy hover:underline">
              Go to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">New password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-btn border border-line px-3 py-2"
                autoComplete="new-password"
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
              />
            </label>
            {error && <p className="rounded-btn bg-error-tint px-3 py-2 text-sm text-error">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-btn bg-amber py-3 text-sm font-semibold text-on-accent hover:bg-amber-hover disabled:opacity-50"
            >
              {busy ? "Saving…" : "Update password"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
