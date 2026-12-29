"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card } from "@/components/ui/primitives";
import { publicApi, type GoogleResult } from "@/lib/api/public";
import { destination } from "./login-view";
import { signInError } from "./role-gate";
import { GOOGLE_NEXT, SplitLoginCard } from "./split-login-card";

/** Finishes "Sign in with Google": straight in, or the emailed code, or sign-up for someone new. */
export function GoogleReturn() {
  const router = useRouter();
  const params = useSearchParams();
  const started = useRef(false);
  const [result, setResult] = useState<GoogleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const take = useCallback((answer: GoogleResult) => {
    if (answer.status === "signed_in" && answer.session) router.replace(destination(answer.session, window.sessionStorage.getItem(GOOGLE_NEXT)));
    else setResult(answer);
  }, [router]);

  useEffect(() => {
    // Google's code works once, so it must never be sent twice.
    if (started.current) return;
    started.current = true;
    const from = { code: params.get("code"), state: params.get("state") };
    const finish = from.code && from.state
      ? publicApi.googleFinish(from.code, from.state)
      : Promise.reject(new Error(params.get("error") === "access_denied" ? "You cancelled the Google sign-in." : "Start the Google sign-in again."));
    window.history.replaceState(null, "", "/login/google");
    finish.then(take).catch((err) => setError(message(err)));
  }, [params, take]);

  const send = async (typed?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      take(await publicApi.googleCode(typed));
      if (!typed) setNotice("A new code is on its way.");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  if (result?.status === "no_account" && result.email && result.email_proof) {
    return <Frame><SplitLoginCard variant="stacked" panelLabel="CREATE ACCOUNT" allowSelfRegister
      verified={{ email: result.email, full_name: result.full_name ?? "", email_proof: result.email_proof }}
      onRegister={async (fields) => { try { await publicApi.register(fields); } catch (err) { throw new Error(signInError(err)); } }}
      onSuccess={() => router.replace("/login")} /></Frame>;
  }

  return <Frame><Card className="w-full max-w-md p-8">
    {result?.status === "code_required" ? <form onSubmit={(e: FormEvent) => { e.preventDefault(); void send(code.trim()); }}>
      <h1 className="font-display text-2xl text-navy">Check your email</h1>
      <p className="mt-2 text-sm break-words text-muted">We sent a 6-digit code to {result.email}. It expires in 10 minutes.</p>
      <label htmlFor="google-code" className="mt-6 block text-xs font-semibold text-muted">Sign-in code</label>
      <input id="google-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="The 6-digit code from the email"
        maxLength={6} required autoFocus className="mt-2 w-full border-b border-line bg-transparent pb-2.5 text-sm tracking-[0.3em] text-navy focus:border-navy focus:outline-none" />
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-success-ink">{notice}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4"><Button type="submit" disabled={busy}>{busy ? "One moment…" : "Sign in"}</Button>
        <button type="button" disabled={busy} onClick={() => void send()} className="text-sm font-semibold text-violet hover:underline">Send a new code</button></div>
    </form>
      : result ? <>
        <h1 className="font-display text-2xl text-navy">No account yet</h1>
        <p className="mt-2 text-sm break-words text-muted">Nobody has signed up with {result.email}. Create an account from the home page, or sign in with another email.</p>
        <Back />
      </>
      : error ? <><h1 className="font-display text-2xl text-navy">We couldn&apos;t sign you in</h1><p role="alert" className="mt-2 text-sm text-navy">{error}</p><Back /></>
      : <p role="status" className="py-6 text-center text-sm text-muted">Signing you in…</p>}
  </Card></Frame>;
}

const message = (err: unknown) => (err instanceof Error && err.constructor === Error ? err.message : signInError(err));

function Frame({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10">{children}</main>;
}

function Back() {
  return <p className="mt-6 flex flex-wrap gap-5 text-sm font-semibold text-violet"><Link href="/login" className="hover:underline">Back to sign in</Link><Link href="/" className="hover:underline">Home page</Link></p>;
}
