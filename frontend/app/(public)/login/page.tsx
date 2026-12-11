"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const [stage, setStage] = useState<"email" | "mfa">("email");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");

  function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStage("mfa");
    setNotice("Sign-in is not connected yet. No verification code was sent and no session was created.");
  }

  return <main className="min-h-[calc(100vh-260px)] bg-bg px-5 py-12 sm:py-20"><div className="mx-auto grid max-w-5xl overflow-hidden rounded-card border border-line bg-white shadow-card lg:grid-cols-[1fr_0.9fr]">
    <section className="p-7 sm:p-12"><Link href="/" className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-navy"><ArrowLeft className="size-4" /> Back to LexScribe</Link>
      {stage === "email" ? <><span className="grid size-12 place-items-center rounded-xl bg-cream text-navy"><LockKeyhole className="size-6" /></span><p className="eyebrow mt-7">Secure client access</p><h1 className="mt-2 font-display text-4xl font-bold text-navy">Sign in to your workspace</h1><p className="mt-3 max-w-md text-sm leading-6 text-muted">Use your work email to continue. Multi-factor verification will be required when identity services are connected.</p>
        <form onSubmit={requestCode} className="mt-8 space-y-5"><label className="block text-sm font-semibold text-navy">Work email<span className="mt-1.5 flex h-12 items-center gap-3 rounded-btn border border-line px-3.5 focus-within:border-violet"><Mail className="size-4 text-muted" /><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@firm.com" className="w-full bg-transparent text-sm text-navy outline-none" /></span></label><button type="submit" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-amber px-4 text-sm font-bold text-navy hover:bg-amber-hover">Continue with email <ArrowRight className="size-4" /></button></form>
      </> : <><button type="button" onClick={() => { setStage("email"); setNotice(""); }} className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-navy"><ArrowLeft className="size-4" /> Change email</button><span className="grid size-12 place-items-center rounded-xl bg-cream text-navy"><KeyRound className="size-6" /></span><p className="eyebrow mt-7">Multi-factor verification</p><h1 className="mt-2 font-display text-4xl font-bold text-navy">Verification step preview</h1><p className="mt-3 text-sm leading-6 text-muted">After identity services are connected, a verification code will be sent to <strong className="text-navy">{email}</strong>.</p><form onSubmit={(event) => { event.preventDefault(); setNotice("Verification is unavailable until the identity provider is configured."); }} className="mt-8 space-y-5"><label className="block text-sm font-semibold text-navy">6-digit verification code<input disabled inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" className="mt-1.5 h-12 w-full rounded-btn border border-line bg-bg px-3.5 text-center font-mono text-lg tracking-[0.4em] text-muted outline-none" /></label><button type="submit" disabled className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-amber px-4 text-sm font-bold text-navy disabled:cursor-not-allowed disabled:opacity-50">Verify and sign in <ShieldCheck className="size-4" /></button></form></>}
      {notice && <p role="status" className="mt-5 rounded-xl border border-warning/30 bg-warning-tint p-3 text-sm leading-6 text-warning-ink">{notice}</p>}
      <p className="mt-8 text-sm text-muted">Need access? <Link href="/confidentiality" className="font-semibold text-terracotta hover:underline">Contact our team</Link></p>
    </section>
    <aside className="flex flex-col justify-between bg-navy p-7 text-white sm:p-12"><div><span className="grid size-12 place-items-center rounded-xl bg-white/10 text-[#ffd58b]"><ShieldCheck className="size-6" /></span><h2 className="mt-7 font-display text-3xl font-bold">Built for sensitive legal work.</h2><p className="mt-3 text-sm leading-6 text-white/70">Your client workspace is designed to keep matter details and transcript delivery in one controlled place.</p></div><div className="mt-10 rounded-xl border border-white/15 bg-white/5 p-4 text-sm leading-6 text-white/75"><strong className="text-white">Preview mode.</strong> Identity provider, MFA delivery, and session-based access are not configured yet. This form does not authenticate a user.</div></aside>
  </div></main>;
}
