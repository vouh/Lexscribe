"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, LoaderCircle, Mail, ShieldCheck } from "lucide-react";
import {
  ApiError,
  completePasswordReset,
  getGoogleAuthorizationUrl,
  getPublicAuthSession,
  registerPublicClient,
  requestPasswordReset,
  resendPublicVerification,
  requestQuoteEstimate,
  startPublicSignIn,
  submitPublicEnquiry,
  verifySignInMfa,
  verifyPublicRegistration,
  type AppRole,
  type QuoteEstimateRequest,
  type QuoteEstimateResponse,
} from "@/lib/api/client";

const inputClass = "mt-1.5 h-11 w-full rounded-btn border border-line bg-white px-3.5 text-sm text-navy outline-none transition focus:border-[#2563eb] focus:ring-2 focus:ring-[#bfdbfe]";
const labelClass = "block text-sm font-semibold text-navy";
const buttonClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-[#2563eb] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] disabled:cursor-not-allowed disabled:opacity-50";

export function PublicQuoteEstimator() {
  const [fields, setFields] = useState<QuoteEstimateRequest>({
    audio_minutes: 60,
    speaker_count: 2,
    audio_quality: "good",
    heavy_accents: false,
    transcript_type: "texas_ufm",
    verbatim_style: "clean",
    timestamping: false,
    turnaround: "standard",
  });
  const [quote, setQuote] = useState<QuoteEstimateResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function set<K extends keyof QuoteEstimateRequest>(key: K, value: QuoteEstimateRequest[K]) {
    setFields((current) => ({ ...current, [key]: value }));
    setQuote(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setQuote(null);
    setBusy(true);
    try {
      setQuote(await requestQuoteEstimate(fields));
    } catch (cause) {
      setError(publicApiError(cause, "We could not get an estimate right now. Your selections are still on this page; try again shortly."));
    } finally {
      setBusy(false);
    }
  }

  return <section id="quote-estimator" className="mx-auto grid max-w-[1120px] gap-8 px-6 py-12 lg:grid-cols-[0.7fr_1.3fr] lg:px-10">
    <div><p className="eyebrow">Instant estimate</p><h2 className="mt-3 font-display text-3xl font-bold text-navy">Estimate before you create an account.</h2><p className="mt-4 text-base leading-7 text-muted">Enter recording and transcript requirements. The pricing service returns the estimate and delivery window; this page does not calculate a price.</p><p className="mt-4 text-sm leading-6 text-muted">This estimate contains no matter name or recording file. Final pricing is confirmed when the order is submitted.</p></div>
    <div className="rounded-card border border-line bg-white p-5 sm:p-7">
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
        <Field label="Audio length (minutes)"><input required type="number" min="1" max="10000" value={fields.audio_minutes} onChange={(event) => set("audio_minutes", Number(event.target.value))} className={inputClass} /></Field>
        <Field label="Number of speakers"><input required type="number" min="1" max="100" value={fields.speaker_count} onChange={(event) => set("speaker_count", Number(event.target.value))} className={inputClass} /></Field>
        <Field label="Audio quality"><select value={fields.audio_quality} onChange={(event) => set("audio_quality", event.target.value as QuoteEstimateRequest["audio_quality"])} className={inputClass}><option value="good">Clear and consistent</option><option value="mixed">Mixed or inconsistent</option><option value="poor">Poor</option></select></Field>
        <Field label="Transcript format"><select value={fields.transcript_type} onChange={(event) => set("transcript_type", event.target.value as QuoteEstimateRequest["transcript_type"])} className={inputClass}><option value="texas_ufm">Texas UFM</option><option value="federal">Federal</option><option value="plain_verbatim">Plain Verbatim</option></select></Field>
        <Field label="Verbatim style"><select value={fields.verbatim_style} onChange={(event) => set("verbatim_style", event.target.value as QuoteEstimateRequest["verbatim_style"])} className={inputClass}><option value="clean">Clean verbatim</option><option value="true">True verbatim</option></select></Field>
        <Field label="Turnaround"><select value={fields.turnaround} onChange={(event) => set("turnaround", event.target.value as QuoteEstimateRequest["turnaround"])} className={inputClass}><option value="standard">Standard</option><option value="expedited">Expedited</option><option value="rush">Rush</option><option value="same_day">Same-day</option></select></Field>
        <label className="flex min-h-11 items-center gap-3 rounded-btn border border-line px-3 text-sm text-navy-soft"><input type="checkbox" checked={fields.heavy_accents} onChange={(event) => set("heavy_accents", event.target.checked)} className="size-4 accent-[#2563eb]" />Heavy accents or non-native speakers</label>
        <label className="flex min-h-11 items-center gap-3 rounded-btn border border-line px-3 text-sm text-navy-soft"><input type="checkbox" checked={fields.timestamping} onChange={(event) => set("timestamping", event.target.checked)} className="size-4 accent-[#2563eb]" />Include timestamps</label>
        <div className="sm:col-span-2"><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Requesting estimate…" : "Get my estimate"}</button></div>
      </form>
      {error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm leading-6 text-error">{error}</p>}
      {quote && <div aria-live="polite" className="mt-5 rounded-xl border border-line bg-bg p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Estimated service price</p>
        <p className="mt-1 font-display text-4xl font-bold tabular-nums text-navy">{formatMoney(quote.total_amount_minor, quote.currency)}</p>
        <p className="mt-2 text-sm text-navy-soft">Estimated delivery: <strong>{quote.delivery_estimate}</strong></p>
        <p className="mt-1 text-xs text-muted">Valid until {formatDate(quote.expires_at)} · Ref {quote.quote_id}</p>
        <p className="mt-3 text-xs leading-5 text-muted">This estimate is not attached to an account yet. Final pricing is confirmed from your complete order details.</p>
        <div className="mt-4 flex flex-wrap gap-3"><Link href="/register" className={buttonClass}>Create client account <ArrowRight className="size-4" /></Link><Link href="/contact" className="inline-flex min-h-11 items-center rounded-btn border border-line px-4 py-2 text-sm font-bold text-navy hover:bg-cream">Ask about this work</Link></div>
      </div>}
    </div>
  </section>;
}

export function PublicEnquiryForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(""); setSent(false);
    try {
      await submitPublicEnquiry({
        name: String(form.get("name") ?? "").trim(),
        firm: String(form.get("firm") ?? "").trim(),
        email: String(form.get("email") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim() || undefined,
        message: String(form.get("message") ?? "").trim(),
      });
      formElement.reset();
      setSent(true);
    } catch (cause) {
      setError(publicApiError(cause, "The enquiry service is not connected yet. Your message was not sent; please try again later."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-3xl px-6 py-12 lg:px-10">
    <div className="rounded-card border border-line bg-white p-5 sm:p-8">
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
        <Field label="Your name"><input required name="name" autoComplete="name" maxLength={120} className={inputClass} /></Field>
        <Field label="Firm or organization"><input required name="firm" autoComplete="organization" maxLength={160} className={inputClass} /></Field>
        <Field label="Work email"><input required type="email" name="email" autoComplete="email" maxLength={254} className={inputClass} /></Field>
        <Field label="Phone (optional)"><input type="tel" name="phone" autoComplete="tel" maxLength={40} className={inputClass} /></Field>
        <div className="sm:col-span-2"><Field label="How can we help?"><textarea required name="message" minLength={10} maxLength={4000} rows={5} className="mt-1.5 w-full rounded-btn border border-line bg-white px-3.5 py-3 text-sm text-navy outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#bfdbfe]" /></Field><p className="mt-2 text-xs leading-5 text-muted">Do not include confidential matter details or attach recordings here.</p></div>
        <div className="sm:col-span-2"><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Sending…" : "Send enquiry"}</button></div>
      </form>
      {error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm leading-6 text-error">{error}</p>}
      {sent && <p role="status" className="mt-5 flex gap-2 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm leading-6 text-navy-soft"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green" />Your enquiry was received. Our team will follow up using the email you provided.</p>}
    </div>
  </section>;
}

export function ClientRegistrationForm() {
  const [stage, setStage] = useState<"register" | "verify" | "verified">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState("");

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const nextEmail = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirm_password") ?? "");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      setBusy(false);
      return;
    }
    try {
      const result = await registerPublicClient({ name: String(form.get("name") ?? "").trim(), email: nextEmail, password });
      if (result.verification_required !== true) throw new Error("The service did not confirm that email verification is required.");
      setName(String(form.get("name") ?? "").trim());
      setEmail(nextEmail);
      setStage("verify");
    } catch (cause) {
      setError(publicApiError(cause, "Account registration is not connected yet. No account was confirmed."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      const result = await verifyPublicRegistration(email, code.trim());
      if (result.verified !== true) throw new Error("The service did not confirm verification.");
      setStage("verified");
    } catch (cause) {
      setError(publicApiError(cause, "We could not verify that code. Check it and try again."));
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setError(""); setVerificationNotice(""); setResendBusy(true);
    try {
      await resendPublicVerification(email);
      setVerificationNotice("If this account is awaiting verification, a new code has been sent.");
    } catch (cause) {
      setError(publicApiError(cause, "Resending the verification code is not connected yet."));
    } finally { setResendBusy(false); }
  }

  return <section className="mx-auto max-w-2xl px-6 py-12 lg:px-10">
    <div className="rounded-card border border-line bg-white p-5 sm:p-8">
      {stage === "register" && <><h2 className="font-display text-2xl font-bold text-navy">Create your client account</h2><p className="mt-2 text-sm leading-6 text-muted">We’ll send a verification code to your work email. Your client role is assigned by the service.</p>
        <form onSubmit={register} className="mt-6 space-y-5"><Field label="Full name"><input required name="name" autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></Field><Field label="Work email"><input required type="email" name="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></Field><Field label="Password"><input required type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} className={inputClass} /><span className="mt-1 block text-xs font-normal text-muted">Use at least 12 characters.</span></Field><Field label="Confirm password"><input required type="password" name="confirm_password" autoComplete="new-password" minLength={12} maxLength={128} className={inputClass} /></Field><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Creating account…" : "Create account"}</button></form>
      </>}
      {stage === "verify" && <><p className="eyebrow">Email verification</p><h2 className="mt-2 font-display text-2xl font-bold text-navy">Check your inbox</h2><p className="mt-2 text-sm leading-6 text-muted">Enter the verification code sent to <strong className="text-navy">{email}</strong>.</p><form onSubmit={verify} className="mt-6 space-y-5"><Field label="Verification code"><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" className={`${inputClass} font-mono tracking-[0.25em]`} /></Field><button type="submit" disabled={busy || code.length !== 6} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Verifying…" : "Verify email"}</button></form><div className="mt-4 flex flex-wrap gap-4 text-sm"><button type="button" disabled={resendBusy} onClick={resendCode} className="font-semibold text-[#2563eb] hover:underline disabled:opacity-50">{resendBusy ? "Requesting a new code…" : "Resend code"}</button><button type="button" onClick={() => { setStage("register"); setError(""); }} className="font-semibold text-muted hover:underline">Use a different email</button></div>{verificationNotice && <p role="status" className="mt-3 text-sm text-muted">{verificationNotice}</p>}</>}
      {stage === "verified" && <div role="status"><CheckCircle2 className="size-8 text-green" /><h2 className="mt-3 font-display text-2xl font-bold text-navy">Email verified</h2><p className="mt-2 text-sm leading-6 text-muted">Thanks, {name}. Your email is verified. Sign in to continue.</p><Link href="/login" className={`${buttonClass} mt-6`}>Continue to sign in <ArrowRight className="size-4" /></Link></div>}
      {error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm leading-6 text-error">{error}</p>}
    </div>
    {stage === "register" && <p className="mt-5 text-center text-sm text-muted">Already registered? <Link href="/login" className="font-semibold text-[#2563eb] hover:underline">Sign in</Link></p>}
  </section>;
}

export function PublicSignInForm({ audience = "client" }: { audience?: "client" | "staff" }) {
  const router = useRouter();
  const demoAuth = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEMO_AUTH === "true";
  const [mode, setMode] = useState<"sign-in" | "mfa" | "forgot" | "reset-sent">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    if (demoAuth) {
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : null;
      const demoHome = audience === "client" ? "/client" : safeNext?.startsWith("/worker") ? "/worker" : "/admin";
      router.replace(safeNext && (safeNext.startsWith("/client") || safeNext.startsWith("/worker") || safeNext.startsWith("/admin")) ? safeNext : demoHome);
      return;
    }
    try {
      const result = await startPublicSignIn(email.trim(), password, audience);
      if (!result.challenge_id?.trim()) throw new Error("The sign-in service did not start an MFA challenge.");
      setChallengeId(result.challenge_id);
      setMode("mfa");
    } catch (cause) {
      setError(publicApiError(cause, "Sign-in is not connected yet. No session was created."));
    } finally { setBusy(false); setPassword(""); }
  }

  async function verifyMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const result = await verifySignInMfa(challengeId, code, audience);
      if (!["client", "worker", "admin"].includes(result.role)) {
        throw new Error("The sign-in service returned an invalid role.");
      }
      if (audience === "staff" && result.role === "client") {
        setError("This account does not have staff access. Use the client sign-in page.");
        return;
      }
      if (audience === "client" && result.role !== "client") {
        setError("This account does not have client access. Use the staff sign-in page.");
        return;
      }
      const session = await getPublicAuthSession();
      if (session.role !== result.role) throw new Error("The signed-in session role did not match the verified account.");
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : null;
      const targetMatchesRole = result.role === "client" ? safeNext?.startsWith("/client")
        : result.role === "worker" ? safeNext?.startsWith("/worker") : safeNext?.startsWith("/admin");
      router.replace(targetMatchesRole && safeNext ? safeNext : roleHome(result.role));
    } catch (cause) {
      setError(publicApiError(cause, "MFA verification is not connected yet. You are not signed in."));
    } finally { setBusy(false); }
  }

  async function forgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setMode("reset-sent");
    } catch (cause) {
      setError(publicApiError(cause, "Password reset is not connected yet. No reset email was confirmed."));
    } finally { setBusy(false); }
  }

  async function googleSignIn() {
    setError(""); setBusy(true);
    try {
      const result = await getGoogleAuthorizationUrl();
      const target = new URL(result.authorization_url, window.location.origin);
      if (target.protocol !== "https:" && target.origin !== window.location.origin) throw new Error("The Google sign-in link is not secure.");
      if (target.protocol !== "https:" && window.location.protocol !== "http:") throw new Error("The Google sign-in link is not secure.");
      window.location.assign(target.href);
    } catch (cause) {
      setError(publicApiError(cause, "Google sign-in is not configured yet."));
      setBusy(false);
    }
  }

  const title = audience === "staff" ? "Staff and Admin sign in" : "Client sign in";
  return <section className="mx-auto max-w-2xl px-6 py-12 lg:px-10"><div className="rounded-card border border-line bg-white p-5 sm:p-8">
    {mode === "sign-in" && <><p className="eyebrow">Secure access</p><h1 className="mt-2 font-display text-3xl font-bold text-navy">{title}</h1><p className="mt-2 text-sm leading-6 text-muted">Continue with your account. The service verifies your role and sends a second factor before creating a session.</p>
      <form onSubmit={signIn} className="mt-6 space-y-5"><Field label="Work email"><input required type="email" autoComplete="username" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></Field><Field label="Password"><input required={!demoAuth} type="password" autoComplete="current-password" maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} />{demoAuth && <span className="mt-1 block text-xs font-normal text-muted">Local preview: any password works.</span>}</Field><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Checking…" : "Continue with email"}</button></form>
      {audience === "client" && <button type="button" disabled={busy} onClick={googleSignIn} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-btn border border-line px-4 py-2.5 text-sm font-semibold text-navy hover:bg-cream disabled:opacity-50"><GoogleMark /> Continue with Google</button>}
      <button type="button" onClick={() => { setMode("forgot"); setError(""); }} className="mt-5 text-sm font-semibold text-[#2563eb] hover:underline">Forgot password?</button>
    </>}
    {mode === "mfa" && <><ShieldCheck className="size-8 text-[#2563eb]" /><p className="eyebrow mt-4">Multi-factor verification</p><h1 className="mt-2 font-display text-3xl font-bold text-navy">Check your email</h1><p className="mt-2 text-sm leading-6 text-muted">Enter the six-digit code sent to <strong className="text-navy">{email}</strong>.</p><form onSubmit={verifyMfa} className="mt-6 space-y-5"><Field label="Verification code"><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" className={`${inputClass} font-mono tracking-[0.25em]`} /></Field><button type="submit" disabled={busy || code.length !== 6} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Verifying…" : "Verify and sign in"}</button></form><button type="button" onClick={() => { setMode("sign-in"); setCode(""); setError(""); }} className="mt-4 text-sm font-semibold text-[#2563eb] hover:underline">Back to sign in</button></>}
    {mode === "forgot" && <><Mail className="size-8 text-[#2563eb]" /><p className="eyebrow mt-4">Account recovery</p><h1 className="mt-2 font-display text-3xl font-bold text-navy">Reset your password</h1><p className="mt-2 text-sm leading-6 text-muted">We’ll send reset instructions if an account matches this address.</p><form onSubmit={forgotPassword} className="mt-6 space-y-5"><Field label="Work email"><input required type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></Field><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Sending…" : "Send reset instructions"}</button></form><button type="button" onClick={() => { setMode("sign-in"); setError(""); }} className="mt-4 text-sm font-semibold text-[#2563eb] hover:underline">Back to sign in</button></>}
    {mode === "reset-sent" && <div role="status"><CheckCircle2 className="size-8 text-green" /><h1 className="mt-3 font-display text-3xl font-bold text-navy">Check your inbox</h1><p className="mt-2 text-sm leading-6 text-muted">If an account matches <strong className="text-navy">{email}</strong>, reset instructions have been sent.</p><button type="button" onClick={() => setMode("sign-in")} className={`${buttonClass} mt-6`}>Return to sign in</button></div>}
    {error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm leading-6 text-error">{error}</p>}
  </div><p className="mt-5 text-center text-sm text-muted">{audience === "staff" ? <>Client? <Link href="/login" className="font-semibold text-[#2563eb] hover:underline">Use client sign in</Link></> : <>Need an account? <Link href="/register" className="font-semibold text-[#2563eb] hover:underline">Create one</Link> · <Link href="/contact" className="font-semibold text-[#2563eb] hover:underline">Contact us</Link></>}</p></section>;
}

export function PasswordResetCompletionForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm_password") ?? "")) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true); setError("");
    try {
      const result = await completePasswordReset(token, password);
      if (result.password_updated !== true) throw new Error("Password update was not confirmed.");
      setUpdated(true);
    } catch (cause) {
      setError(publicApiError(cause, "This reset link is invalid or expired. Request a new password reset email."));
    } finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-2xl px-6 py-12 lg:px-10"><div className="rounded-card border border-line bg-white p-5 sm:p-8">
    {updated ? <div role="status"><CheckCircle2 className="size-8 text-green" /><h1 className="mt-3 font-display text-3xl font-bold text-navy">Password updated</h1><p className="mt-2 text-sm leading-6 text-muted">You can now sign in with your new password.</p><Link href="/login" className={`${buttonClass} mt-6`}>Go to sign in</Link></div> : <><p className="eyebrow">Account recovery</p><h1 className="mt-2 font-display text-3xl font-bold text-navy">Choose a new password</h1>{token ? <form onSubmit={submit} className="mt-6 space-y-5"><Field label="New password"><input required type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} className={inputClass} /><span className="mt-1 block text-xs font-normal text-muted">Use at least 12 characters.</span></Field><Field label="Confirm new password"><input required type="password" name="confirm_password" autoComplete="new-password" minLength={12} maxLength={128} className={inputClass} /></Field><button type="submit" disabled={busy} className={buttonClass}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Updating password…" : "Update password"}</button></form> : <p className="mt-3 text-sm leading-6 text-muted">This reset link is missing its token. Request a new reset email from <Link href="/login" className="font-semibold text-[#2563eb] hover:underline">sign in</Link>.</p>}</>}
    {error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm leading-6 text-error">{error}</p>}
  </div></section>;
}

function roleHome(role: AppRole) {
  if (role === "admin") return "/admin";
  if (role === "worker") return "/worker";
  return "/client";
}

function GoogleMark() {
  return <span aria-hidden className="grid size-5 place-items-center rounded-full border border-line text-xs font-bold text-[#4285f4]">G</span>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={labelClass}>{label}{children}</label>;
}

function publicApiError(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 404) return fallback;
  if (error instanceof ApiError && error.status === 429) return "Too many attempts. Please wait a little and try again.";
  if (error instanceof ApiError && error.status === 401) return "We could not verify this request. Check your details or try again later.";
  if (error instanceof ApiError && (error.status === 400 || error.status === 422)) return "Some details need attention. Check the form and try again.";
  if (error instanceof ApiError && error.status >= 500) return "The service is temporarily unavailable. Please try again later.";
  if (error instanceof Error && error.message === "The Google sign-in link is not secure.") return error.message;
  return "We could not reach the service. Check your connection and try again.";
}

function formatMoney(amountMinor: number, currency: string) {
  try {
    if (!Number.isFinite(amountMinor) || !/^[A-Z]{3}$/.test(currency)) throw new Error();
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountMinor / 100);
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
