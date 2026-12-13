"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Scale, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { publicApi } from "@/lib/api/public";

type Mode = "signin" | "register" | "forgot" | "sent" | "pending";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9._-]{1,63}$/;

type RegisterFields = {
  email: string;
  password: string;
  full_name: string;
  username: string;
  role: "client" | "transcriber" | "proofreader" | "certifier";
};

type SplitLoginCardProps = {
  /** Subtitle under the logo on the dark panel, e.g. "STAFF LOGIN" or "CLIENT PORTAL". */
  panelLabel?: string;
  /**
   * `side` — blue brand left / white form right (admin & /login).
   * `stacked` — white form on top, blue brand on the bottom half with the chevron inverted upward (public site modal).
   */
  variant?: "side" | "stacked";
  /** Show the "Continue with Google" button (used on the public site modal). */
  showGoogle?: boolean;
  /** Optional close handler when rendered inside a modal overlay. */
  onClose?: () => void;
  /** Called with the entered email when the user signs in (accepts any credentials for now). */
  onSuccess: (email: string) => void;
  /**
   * Real sign-in: checks the credentials and resolves on success, or throws with a message to show.
   * When omitted, the card keeps its demo behaviour and accepts any credentials.
   */
  onSignIn?: (email: string, password: string) => Promise<void>;
  /**
   * Self-registration handler (public Client Portal only). Staff accounts are created
   * by an admin on Users & Roles — /login must not offer Create account.
   */
  onRegister?: (fields: RegisterFields) => Promise<void>;
  /** When true with onRegister, show Create account. Default false so /login stays sign-in only. */
  allowSelfRegister?: boolean;
  /** Sends the password reset email via Resend (POST /api/v1/public/password-recovery). */
  onForgotPassword?: (email: string) => Promise<void>;
  className?: string;
};

async function sendResetEmail(email: string) {
  await publicApi.passwordRecovery(email);
}

export function SplitLoginCard({
  panelLabel = "STAFF LOGIN",
  variant = "side",
  showGoogle = false,
  onClose,
  onSuccess,
  onSignIn,
  onRegister,
  allowSelfRegister = false,
  onForgotPassword = sendResetEmail,
  className,
}: SplitLoginCardProps) {
  const stacked = variant === "stacked";
  const canSelfRegister = Boolean(allowSelfRegister && onRegister);
  const [mode, setMode] = useState<Mode>("signin");

  // Sign-in form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Register form (username compulsory — used in "Good morning …")
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [requestedRole, setRequestedRole] = useState<RegisterFields["role"]>("client");
  const [pendingMessage, setPendingMessage] = useState("");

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

  const openRegister = () => {
    setSignInError(null);
    setMode("register");
  };

  const backToSignIn = () => {
    setResetError(null);
    setSignInError(null);
    setMode("signin");
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSignIn) {
      onSuccess(email.trim() || "admin@lexscribe.com");
      return;
    }
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address) || !password) {
      setSignInError("Enter your email address and password.");
      return;
    }
    setSignInError(null);
    setSigningIn(true);
    try {
      await onSignIn(address, password);
      onSuccess(address);
    } catch (err) {
      setSignInError(err instanceof Error && err.message ? err.message : "We could not sign you in. Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSelfRegister || !onRegister) return;
    const address = email.trim();
    const handle = username.trim();
    const name = fullName.trim();
    if (!name) {
      setSignInError("Enter your full name.");
      return;
    }
    if (!USERNAME_PATTERN.test(handle)) {
      setSignInError("Username is required (letters/numbers; used in greetings, e.g. Kibiru).");
      return;
    }
    if (!EMAIL_PATTERN.test(address) || password.length < 8) {
      setSignInError("Enter a valid email and a password of at least 8 characters.");
      return;
    }
    setSignInError(null);
    setSigningIn(true);
    try {
      await onRegister({
        email: address,
        password,
        full_name: name,
        username: handle,
        role: requestedRole,
      });
      setPendingMessage(
        "Your account was created and is awaiting admin approval. You will be able to sign in once an admin approves it.",
      );
      setMode("pending");
    } catch (err) {
      setSignInError(err instanceof Error && err.message ? err.message : "We could not create your account.");
    } finally {
      setSigningIn(false);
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
      await onForgotPassword(address);
      setSentTo(address);
      setMode("sent");
    } catch {
      setResetError("We could not send the reset link. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const heading =
    mode === "signin"
      ? "Sign in"
      : mode === "register"
        ? "Create account"
        : mode === "pending"
          ? "Awaiting approval"
          : mode === "forgot"
            ? "Reset password"
            : "Check your email";

  const brand = (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center bg-sidebar text-center text-on-navy",
        stacked
          ? "z-0 -mt-5 min-h-[140px] gap-2 rounded-b-[24px] px-8 pb-8 pt-12"
          : "z-10 justify-between rounded-t-[24px] px-8 py-10 shadow-pop md:w-[44%] md:rounded-[24px] md:py-14",
      )}
      style={{
        // Side: chevron points right. Stacked: same motif inverted — peak points up into the white form.
        clipPath: stacked
          ? "polygon(0 22%, 50% 0, 100% 22%, 100% 100%, 0 100%)"
          : "polygon(0 0, 94% 0, 100% 50%, 94% 100%, 0 100%)",
      }}
    >
      <div className={cn("flex flex-col items-center gap-2", !stacked && "flex-1 justify-center gap-3")}>
        <Scale className={cn("text-amber", stacked ? "size-9" : "size-12")} strokeWidth={1.6} aria-hidden />
        <div className="leading-none">
          <p className={cn("font-display font-bold text-white", stacked ? "text-2xl" : "text-3xl")}>LexScribe</p>
          <p className="mt-1.5 text-[11px] tracking-[0.38em] text-on-navy/80">SOLUTIONS</p>
        </div>
      </div>
      <p
        className={cn(
          "text-[11px] font-semibold uppercase tracking-[0.26em] text-amber/90",
          stacked ? "mt-3" : "mt-8",
        )}
      >
        {panelLabel}
      </p>
    </div>
  );

  return (
    <div
      className={cn(
        "relative flex w-full items-stretch",
        stacked ? "max-w-[440px] flex-col" : "max-w-[780px] flex-col md:flex-row",
        className,
      )}
    >
      {!stacked && brand}

      {/* White form — full rectangle on public (stacked); right panel on admin (side) */}
      <div
        className={cn(
          "relative flex flex-1 flex-col justify-center bg-surface",
          stacked
            ? "z-10 rounded-t-[24px] px-8 pt-10 pb-10 shadow-card"
            : "rounded-b-[24px] px-8 py-10 shadow-card md:-ml-6 md:my-4 md:rounded-r-[24px] md:rounded-bl-none md:pl-14 md:pr-12 md:py-12",
        )}
      >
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder={onSignIn ? "Your password" : "Enter any password"}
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

            {signInError && (
              <p role="alert" className="text-sm text-error">
                {signInError}
              </p>
            )}

            <div className="pt-2 text-center">
              <button
                type="submit"
                disabled={signingIn}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {signingIn ? "Signing in…" : "Sign In"}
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
                  onClick={() => onSuccess("google-user@lexscribe.com")}
                  className="flex w-full items-center justify-center gap-3 rounded-pill border border-line bg-surface px-5 py-2.5 text-xs font-semibold text-navy shadow-sm transition-colors hover:bg-cream"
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

            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center">
              <button
                type="button"
                onClick={openForgot}
                className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
              >
                Forgot Password?
              </button>
              {canSelfRegister && (
                <button
                  type="button"
                  onClick={openRegister}
                  className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
                >
                  Create account
                </button>
              )}
            </p>
          </form>
        )}

        {mode === "register" && canSelfRegister && onRegister && (
          <form onSubmit={handleRegister} className="mt-8 space-y-5">
            <div>
              <label
                htmlFor="reg-fullname"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Full name
              </label>
              <input
                id="reg-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                placeholder="Kelvin Kibiru"
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="reg-username"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Username <span className="text-terracotta">(required)</span>
              </label>
              <input
                id="reg-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="Kibiru"
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-muted">Shown in greetings, e.g. “Good morning Kibiru”.</p>
            </div>
            <div>
              <label
                htmlFor="reg-role"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Requested role
              </label>
              <select
                id="reg-role"
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value as RegisterFields["role"])}
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy focus:border-navy focus:outline-none"
              >
                <option value="client">Client</option>
                <option value="transcriber">Transcriber</option>
                <option value="proofreader">Proofreader</option>
                <option value="certifier">Certifier</option>
              </select>
              <p className="mt-1.5 text-[11px] text-muted">An admin confirms or changes this when approving your account.</p>
            </div>
            <div>
              <label
                htmlFor="reg-email"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Email
              </label>
              <input
                id="reg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@lexscribe.com"
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="reg-password"
                className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
              >
                Password
              </label>
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
              />
            </div>
            {signInError && (
              <p role="alert" className="text-sm text-error">
                {signInError}
              </p>
            )}
            <div className="pt-2 text-center">
              <button
                type="submit"
                disabled={signingIn}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {signingIn ? "Creating…" : "Create account"}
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

        {mode === "pending" && (
          <div className="mt-8 space-y-6">
            <p className="text-sm leading-relaxed text-muted">{pendingMessage}</p>
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={backToSignIn}
                className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90"
              >
                Back to Sign In
              </button>
            </div>
          </div>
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
      </div>

      {stacked && brand}
    </div>
  );
}
