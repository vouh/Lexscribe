"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Scale, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getGoogleAuthorizationUrl, getPublicAuthSession, requestPasswordReset, startPublicSignIn, verifySignInMfa } from "@/lib/api/client";

type Mode = "signin" | "mfa" | "forgot" | "sent";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SplitLoginCardProps = {
  /** Subtitle under the logo on the dark left panel. */
  panelLabel?: string;
  /** Show client Google sign-in. */
  showGoogle?: boolean;
  /** Optional close handler when rendered inside a modal overlay. */
  onClose?: () => void;
  /** Client destination after the server confirms the session. */
  destination?: string;
  className?: string;
};

export function SplitLoginCard({
  panelLabel = "CLIENT PORTAL",
  showGoogle = false,
  onClose,
  destination = "/client",
  className,
}: SplitLoginCardProps) {
  const router = useRouter();
  const demoAuth = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEMO_AUTH === "true";
  const [mode, setMode] = useState<Mode>("signin");

  // Sign-in form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Reset-password form
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");

  const openForgot = () => {
    setResetEmail(email.trim());
    setResetError(null);
    setMode("forgot");
  };

  const backToSignIn = () => {
    setResetError(null);
    setMode("signin");
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (demoAuth) {
      router.replace(destination.startsWith("/client") ? destination : "/client");
      return;
    }
    setBusy(true);
    try {
      const result = await startPublicSignIn(email.trim(), password, "client");
      if (!result.challenge_id?.trim()) throw new Error("The sign-in service did not start an MFA challenge.");
      setChallengeId(result.challenge_id);
      setMode("mfa");
    } catch {
      setError("We could not verify those details. Check your email and password, then try again.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  };

  const handleMfa = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await verifySignInMfa(challengeId, code, "client");
      if (result.role !== "client") throw new Error("This account does not have client access.");
      const session = await getPublicAuthSession();
      if (session.role !== "client") throw new Error("The client session was not confirmed.");
      router.replace(destination.startsWith("/client") ? destination : "/client");
    } catch {
      setError("We could not verify that code. Request a new code or try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await getGoogleAuthorizationUrl();
      const target = new URL(result.authorization_url, window.location.origin);
      if (target.protocol !== "https:" && target.origin !== window.location.origin) throw new Error("Invalid OAuth URL");
      if (target.protocol !== "https:" && window.location.protocol !== "http:") throw new Error("Invalid OAuth URL");
      window.location.assign(target.href);
    } catch {
      setError("Google sign-in is not available right now. Please use your email and password.");
      setBusy(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    const address = resetEmail.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setResetError("Enter a valid email address.");
      return;
    }
    setResetError(null);
    setSending(true);
    try {
      await requestPasswordReset(address);
      setSentTo(address);
      setMode("sent");
    } catch {
      setResetError("We could not send the reset link. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const heading = mode === "signin" ? "Sign in" : mode === "mfa" ? "Verify your sign in" : mode === "forgot" ? "Reset password" : "Check your email";

  return (
    <div
      className={cn(
        "relative flex w-full max-w-[780px] flex-col items-stretch md:flex-row",
        className,
      )}
    >
      {/* Left dark brand panel — slightly taller with subtle angled right edge like the reference */}
      <div
        className="relative z-10 flex flex-col items-center justify-between rounded-t-[24px] bg-sidebar px-8 py-10 text-center text-on-navy shadow-pop md:w-[44%] md:rounded-[24px] md:py-14"
        style={{
          clipPath: "polygon(0 0, 94% 0, 100% 50%, 94% 100%, 0 100%)",
        }}
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Scale className="size-12 text-amber" strokeWidth={1.6} aria-hidden />
          <div className="leading-none">
            <p className="font-display text-3xl font-bold text-white">LexScribe</p>
            <p className="mt-1.5 text-[11px] tracking-[0.38em] text-on-navy/80">SOLUTIONS</p>
          </div>
        </div>
        <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.26em] text-amber/90">
          {panelLabel}
        </p>
      </div>

      {/* Right white form panel */}
      <div className="relative flex flex-1 flex-col justify-center rounded-b-[24px] bg-surface px-8 py-10 shadow-card md:-ml-6 md:my-4 md:rounded-r-[24px] md:rounded-bl-none md:pl-14 md:pr-12 md:py-12">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="absolute top-4 right-4 grid size-8 place-items-center rounded-pill text-muted hover:bg-cream hover:text-navy"
          >
            <X className="size-4" />
          </button>
        )}

        <h1 className="font-display text-3xl font-normal text-navy">{heading}</h1>

        {mode === "signin" && (
          <form onSubmit={handleSignIn} className="mt-8 space-y-6">
            <div>
              <label
                htmlFor="login-email"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@lexscribe.com"
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Password
              </label>
              <div className="relative mt-2 flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required={!demoAuth}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={demoAuth ? "Local preview: any password" : "Enter your password"}
                  className="w-full border-b border-line bg-transparent pb-2 pr-8 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-0 bottom-2 text-muted hover:text-navy"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2 text-center">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "Checking…" : "Sign In"}
              </button>
            </div>

            {showGoogle && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-line" />
                  <span className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    or
                  </span>
                  <div className="flex-1 border-t border-line" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-3 rounded-pill border border-line bg-surface px-5 py-2.5 text-xs font-semibold text-navy shadow-sm transition-colors hover:bg-cream disabled:opacity-60"
                >
                  <svg className="size-4" viewBox="0 0 24 24" aria-hidden>
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  Sign in with Google
                </button>
              </>
            )}

            <p className="text-center">
              <button
                type="button"
                onClick={openForgot}
                className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
              >
                Forgot Password?
              </button>
            </p>
          </form>
        )}

        {mode === "mfa" && (
          <form onSubmit={handleMfa} className="mt-8 space-y-6">
            <ShieldCheck className="size-8 text-terracotta" />
            <p className="text-sm leading-relaxed text-muted">Enter the six-digit verification code sent to <strong className="text-navy">{email}</strong>.</p>
            <label htmlFor="login-mfa-code" className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">Verification code</label>
            <input id="login-mfa-code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" className="w-full border-b border-line bg-transparent pb-2 font-mono text-sm tracking-[0.25em] text-navy focus:border-navy focus:outline-none" />
            <button type="submit" disabled={busy || code.length !== 6} className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm hover:opacity-90 disabled:opacity-60">{busy ? "Verifying…" : "Verify and sign in"}</button>
            <button type="button" onClick={() => { setMode("signin"); setCode(""); setError(""); }} className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy">Back to sign in</button>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleReset} noValidate className="mt-8 space-y-6">
            <p className="text-sm leading-relaxed text-muted">
              Enter the email address on your account and we will send you a link to create a new password.
            </p>

            <div>
              <label
                htmlFor="reset-email"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={resetEmail}
                onChange={(e) => {
                  setResetEmail(e.target.value);
                  if (resetError) setResetError(null);
                }}
                placeholder="you@lexscribe.com"
                aria-invalid={resetError ? true : undefined}
                aria-describedby={resetError ? "reset-error" : undefined}
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
              {resetError && (
                <p id="reset-error" role="alert" className="mt-2 text-xs text-error">
                  {resetError}
                </p>
              )}
            </div>

            <div className="pt-2 text-center">
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {sending ? "Sending…" : "Send Reset Link"}
              </button>
            </div>

            <p className="text-center">
              <button
                type="button"
                onClick={backToSignIn}
                className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
              >
                Back to Sign In
              </button>
            </p>
          </form>
        )}

        {mode === "sent" && (
          <div className="mt-8 space-y-6">
            <p className="text-sm leading-relaxed text-muted">
              If an account exists for{" "}
              <span className="font-semibold text-navy">{sentTo}</span>, a password reset link is on its way. The
              link expires after 60 minutes.
            </p>
            <p className="text-xs text-muted">Didn&apos;t get it? Check your spam folder or try again.</p>

            <div className="flex flex-col items-center gap-4 pt-2">
              <button
                type="button"
                onClick={backToSignIn}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90"
              >
                Back to Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(sentTo);
                  setMode("forgot");
                }}
                className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
              >
                Use a different email
              </button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="mt-4 rounded-lg bg-error-tint px-3 py-2 text-xs leading-5 text-error">{error}</p>}
        {mode === "signin" && <p className="mt-4 text-center text-xs text-muted">New to LexScribe? <Link href="/register" className="font-semibold text-navy hover:underline">Create an account</Link></p>}
      </div>
    </div>
  );
}
