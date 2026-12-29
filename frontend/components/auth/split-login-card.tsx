"use client";
import { intakeReferral } from "@/lib/intake-referral";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, Scale, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api/client";
import { publicApi } from "@/lib/api/public";

type Mode = "signin" | "register" | "forgot" | "sent" | "pending";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9._-]{1,63}$/;

type RegisterFields = {
  email: string;
  password: string;
  full_name: string;
  username: string;
  role: "client" | "expert";
  email_proof: string;
};

/** Sign-up runs in four steps: verify the email first, then details, then password. */
type RegisterStep = 1 | 2 | 3 | 4;
const REGISTER_STEPS = ["Email", "Verify", "Details", "Password"] as const;
/** Where to go after Google, kept in this tab while the person is away. */
export const GOOGLE_NEXT = "lexscribe.google-next";
const CODE_PATTERN = /^\d{6}$/;

/** Readable message from an API failure ({detail} body) or a thrown Error. */
function failureMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    try {
      const body = JSON.parse(err.message) as { detail?: unknown };
      if (typeof body.detail === "string") return body.detail;
      if (Array.isArray(body.detail))
        return "Check the highlighted details and try again.";
    } catch {
      /* not JSON */
    }
  }
  if (err instanceof TypeError)
    return "Can't reach the LexScribe server. Check your connection and try again.";
  return err instanceof Error && err.message ? err.message : fallback;
}

type SplitLoginCardProps = {
  /** Subtitle under the logo on the dark panel, e.g. "STAFF LOGIN" or "CLIENT PORTAL". */
  panelLabel?: string;
  /**
   * `side` — blue brand left / white form right (staff /admin → /login, including forgot).
   * `stacked` — single white card with navy chevron footer (public site login/forgot modal only).
   */
  variant?: "side" | "stacked";
  /** Sign-up that starts after Google already proved the email: only the details and a password are left. */
  verified?: { email: string; full_name: string; email_proof: string };
  /** Optional close handler when rendered inside a modal overlay. */
  onClose?: () => void;
  /** Called with the entered email when the user signs in (accepts any credentials for now). */
  onSuccess: (email: string) => void;
  /**
   * Real sign-in: checks the credentials and resolves on success, or throws with a message to show.
   * When omitted, the card keeps its demo behaviour and accepts any credentials.
   */
  onSignIn?: (email: string, password: string, code?: string) => Promise<void>;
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
  verified,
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
  const [mode, setMode] = useState<Mode>(verified ? "register" : "signin");

  // Sign-in form
  const [email, setEmail] = useState(verified?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  // Set once the server answers that this account needs the emailed sign-in code.
  const [needsCode, setNeedsCode] = useState(false);
  const [signInCode, setSignInCode] = useState("");

  // Register form (username compulsory — used in "Good morning …")
  const [fullName, setFullName] = useState(verified?.full_name ?? "");
  const [username, setUsername] = useState("");
  const [requestedRole, setRequestedRole] =
    useState<RegisterFields["role"]>("client");
  const [pendingMessage, setPendingMessage] = useState("");
  const [regStep, setRegStep] = useState<RegisterStep>(verified ? 3 : 1);
  const [code, setCode] = useState("");
  const [emailProof, setEmailProof] = useState(verified?.email_proof ?? "");
  const [codeNotice, setCodeNotice] = useState<string | null>(null);

  // Reset-password form
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");

  // The button shows only when the server has Google set up.
  const [showGoogle, setShowGoogle] = useState(false);
  useEffect(() => {
    intakeReferral();
    if (!onSignIn) return;
    publicApi
      .signInOptions()
      .then((options) => setShowGoogle(options.google))
      .catch(() => {});
    // Only once: the parent passes a new onSignIn on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openGoogle = () =>
    runStep(async () => {
      const { url } = await publicApi.googleStart();
      // Google sends the person back to /login/google, which reads this.
      const next = new URLSearchParams(window.location.search).get("next");
      if (next) window.sessionStorage.setItem(GOOGLE_NEXT, next);
      else window.sessionStorage.removeItem(GOOGLE_NEXT);
      window.location.assign(url);
    }, "We could not open Google. Please try again.");

  const openForgot = () => {
    setResetEmail(email.trim());
    setResetError(null);
    setMode("forgot");
  };

  const openRegister = () => {
    setSignInError(null);
    setRegStep(1);
    setCode("");
    setEmailProof("");
    setCodeNotice(null);
    setMode("register");
  };

  const backToSignIn = () => {
    // After Google this card is only for signing up, so the parent opens the real sign-in page.
    if (verified) return onSuccess(email);
    setResetError(null);
    setSignInError(null);
    setMode("signin");
  };

  const handleSignIn = async (e?: FormEvent) => {
    e?.preventDefault();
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
      // Without the submit event this is a request for a fresh code.
      await onSignIn(address, password, e && needsCode ? signInCode.trim() : undefined);
      onSuccess(address);
    } catch (err) {
      if ((err as { code?: string }).code === "MFA_REQUIRED") {
        setNeedsCode(true);
        setSignInCode("");
        return;
      }
      setSignInError(
        err instanceof Error && err.message
          ? err.message
          : "We could not sign you in. Please try again.",
      );
    } finally {
      setSigningIn(false);
    }
  };

  const runStep = async (work: () => Promise<void>, fallback: string) => {
    setSignInError(null);
    setSigningIn(true);
    try {
      await work();
    } catch (err) {
      setSignInError(failureMessage(err, fallback));
    } finally {
      setSigningIn(false);
    }
  };

  // Step 1 → 2: email a 6-digit code to the address.
  const sendCode = (resend = false) =>
    runStep(async () => {
      const address = email.trim();
      if (!EMAIL_PATTERN.test(address))
        throw new Error("Enter a valid email address.");
      const res = await publicApi.registerStart(address);
      setCode("");
      setCodeNotice(
        resend
          ? `A new code is on its way. ${res.resends_remaining} resend(s) left.`
          : `We sent a 6-digit code to ${address}. It expires in 10 minutes.`,
      );
      setRegStep(2);
    }, "We could not send the code. Please try again.");

  // Step 2 → 3: confirm the code; keep the proof for the final call.
  const verifyCode = () =>
    runStep(async () => {
      if (!CODE_PATTERN.test(code.trim()))
        throw new Error("Enter the 6-digit code from the email.");
      const res = await publicApi.registerVerify(email.trim(), code.trim());
      setEmailProof(res.email_proof);
      setRegStep(3);
    }, "That code didn't work. Please try again.");

  // Step 3 → 4: the server says straight away if the username is taken, and checks again on submit.
  const confirmDetails = () =>
    runStep(async () => {
      if (fullName.trim().length < 2) throw new Error("Enter your full name.");
      if (!username.trim()) throw new Error("Choose a username.");
      if (!USERNAME_PATTERN.test(username.trim()))
        throw new Error(
          "Username needs at least 2 characters and must start with a letter (letters, numbers, . _ - only).",
        );
      await publicApi.registerUsername(email.trim(), username.trim(), emailProof);
      setRegStep(4);
    }, "We could not check that username. Please try again.");

  // Step 4: create the account (pending admin approval).
  const createAccount = () =>
    runStep(async () => {
      if (!onRegister) return;
      if (password.length < 8)
        throw new Error("Use at least 8 characters for your password.");
      await onRegister({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        username: username.trim(),
        role: requestedRole,
        email_proof: emailProof,
      });
      setPendingMessage(
        "Your email is verified and your account is awaiting admin approval. You can sign in once an admin approves it.",
      );
      setMode("pending");
    }, "We could not create your account.");

  const handleRegister = (e: FormEvent) => {
    e.preventDefault();
    if (!canSelfRegister) return;
    if (regStep === 1) void sendCode();
    else if (regStep === 2) void verifyCode();
    else if (regStep === 3) void confirmDetails();
    else void createAccount();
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

  // Stacked card: each view's footer (actions + links) sits on the navy chevron, so its text is light.
  const onNavy = stacked;

  /**
   * Stacked: real navy block (not an overlay on white) so the card bottom is navy end-to-end.
   * Clip-path draws the upward chevron; cutaway shows the white panel behind.
   */
  const footer = (children: ReactNode) =>
    stacked ? (
      <div
        className="-mt-6 space-y-4 bg-sidebar px-6 pt-12 pb-7 text-on-navy"
        style={{
          clipPath: "polygon(0 32px, 50% 0, 100% 32px, 100% 100%, 0 100%)",
        }}
      >
        {children}
      </div>
    ) : (
      <div className="space-y-5">{children}</div>
    );
  const footerLink = onNavy
    ? "text-on-navy/85 hover:text-white"
    : "text-muted hover:text-navy";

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
      <div
        className={cn(
          "flex flex-col items-center gap-2",
          !stacked && "flex-1 justify-center gap-3",
        )}
      >
        <Scale
          className={cn("text-amber", stacked ? "size-9" : "size-12")}
          strokeWidth={1.6}
          aria-hidden
        />
        <div className="leading-none">
          <p
            className={cn(
              "font-display font-bold text-white",
              stacked ? "text-2xl" : "text-3xl",
            )}
          >
            LexScribe
          </p>
          <p className="mt-1.5 text-[11px] tracking-[0.38em] text-on-navy/80">
            SOLUTIONS
          </p>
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
        stacked
          ? "max-w-[440px] flex-col overflow-hidden rounded-[24px] bg-sidebar shadow-pop"
          : "max-w-[780px] flex-col md:flex-row",
        className,
      )}
    >
      {!stacked && brand}

      {/* Form panel — stacked: white top + navy footer siblings; side: solid admin panel */}
      <div
        className={cn(
          "relative flex flex-1 flex-col justify-center",
          stacked
            ? "bg-transparent"
            : "rounded-b-[24px] bg-surface px-8 py-10 shadow-card md:-ml-6 md:my-4 md:rounded-r-[24px] md:rounded-bl-none md:pl-14 md:pr-12 md:py-12",
        )}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="absolute top-4 right-4 z-10 grid size-8 place-items-center rounded-pill text-muted hover:bg-cream hover:text-navy"
          >
            <X className="size-4" />
          </button>
        )}

        {mode === "signin" && (
          <form
            onSubmit={handleSignIn}
            className={cn(stacked ? "contents" : "mt-8")}
          >
            <div
              className={cn(
                stacked
                  ? "space-y-5 bg-surface px-6 pt-8 pb-10"
                  : "space-y-7",
              )}
            >
              <h1
                className={cn(
                  "font-display font-normal text-navy",
                  stacked ? "text-2xl" : "text-3xl",
                )}
              >
                {heading}
              </h1>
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
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setNeedsCode(false);
                  }}
                  autoComplete="email"
                  placeholder="you@lexscribe.com"
                  className="mt-2.5 w-full border-b border-line bg-transparent pb-2.5 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                >
                  Password
                </label>
                <div className="relative mt-2.5 flex items-center">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder={
                      onSignIn ? "Your password" : "Enter any password"
                    }
                    className="w-full border-b border-line bg-transparent pb-2.5 pr-8 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-0 bottom-2.5 text-muted hover:text-navy"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>

              {needsCode && (
                <div>
                  <label
                    htmlFor="login-code"
                    className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                  >
                    Sign-in code
                  </label>
                  <input
                    id="login-code"
                    value={signInCode}
                    onChange={(e) => setSignInCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    title="The 6-digit code from the email"
                    maxLength={6}
                    required
                    autoFocus
                    className="mt-2.5 w-full border-b border-line bg-transparent pb-2.5 text-sm tracking-[0.3em] text-navy focus:border-navy focus:outline-none"
                  />
                  <p className="mt-2 text-xs text-muted">
                    We emailed you a 6-digit code. It expires in 10 minutes.{" "}
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void handleSignIn()}
                      className="font-semibold text-terracotta"
                    >
                      Send a new code
                    </button>
                  </p>
                </div>
              )}

              {signInError && (
                <p role="alert" className="text-sm text-error">
                  {signInError}
                </p>
              )}

              <div className="pt-2 text-center">
                <button
                  type="submit"
                  disabled={signingIn}
                  className="inline-flex min-w-[150px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {signingIn ? "Signing in…" : "Sign In"}
                </button>
              </div>
            </div>

            <div className={cn(!stacked && "mt-6")}>
            {footer(
              <>
                {showGoogle && (
                  <>
                    <p
                      className={cn(
                        "py-1 text-center text-[10px] font-semibold uppercase tracking-[0.14em]",
                        onNavy ? "text-on-navy/80" : "text-muted",
                      )}
                    >
                      or
                    </p>

                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void openGoogle()}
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

                <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-center">
                  <button
                    type="button"
                    onClick={openForgot}
                    className={cn(
                      "text-[10px] font-semibold uppercase tracking-[0.16em]",
                      footerLink,
                    )}
                  >
                    Forgot Password?
                  </button>
                  {canSelfRegister && (
                    <button
                      type="button"
                      onClick={openRegister}
                      className={cn(
                        "text-[10px] font-semibold uppercase tracking-[0.16em]",
                        footerLink,
                      )}
                    >
                      Create account
                    </button>
                  )}
                </p>
              </>,
            )}
            </div>
          </form>
        )}

        {mode === "register" && canSelfRegister && onRegister && (
          <form
            onSubmit={handleRegister}
            className={cn(stacked ? "contents" : "mt-6 space-y-5")}
            noValidate
          >
            <div
              className={cn(
                stacked ? "space-y-4 bg-surface px-6 pt-8 pb-10" : "contents",
              )}
            >
              <h1
                className={cn(
                  "font-display font-normal text-navy",
                  stacked ? "text-2xl" : "text-3xl",
                )}
              >
                {heading}
              </h1>
            <ol
              className="flex items-center gap-2"
              aria-label="Sign-up progress"
            >
              {REGISTER_STEPS.map((name, i) => (
                <li
                  key={name}
                  aria-current={regStep === i + 1 ? "step" : undefined}
                  className={cn(
                    "h-1.5 flex-1 rounded-pill transition-colors",
                    i + 1 <= regStep ? "bg-terracotta" : "bg-line",
                  )}
                >
                  <span className="sr-only">{name}</span>
                </li>
              ))}
            </ol>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
              Step {regStep} of 4: {REGISTER_STEPS[regStep - 1]}
            </p>

            {regStep === 1 && (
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
                  autoFocus
                  placeholder="you@lexscribe.com"
                  className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-muted">
                  We&apos;ll email you a code to confirm it&apos;s yours.
                </p>
              </div>
            )}

            {regStep === 2 && (
              <div>
                {codeNotice && (
                  <p className="mb-4 text-sm text-navy-soft">{codeNotice}</p>
                )}
                <label
                  htmlFor="reg-code"
                  className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                >
                  Verification code
                </label>
                <input
                  id="reg-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit code"
                  className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none font-mono tracking-[0.4em]"
                />
                <p className="mt-2 flex flex-wrap gap-x-4 text-[11px]">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void sendCode(true)}
                    className="font-semibold text-violet hover:underline disabled:opacity-50"
                  >
                    Resend code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignInError(null);
                      setRegStep(1);
                    }}
                    className="font-semibold text-muted hover:text-navy"
                  >
                    Change email
                  </button>
                </p>
              </div>
            )}

            {regStep === 3 && (
              <>
                <p className="text-sm text-navy-soft">
                  <span className="font-semibold text-success-ink">
                    Verified
                  </span>{" "}
                  {email.trim()}
                </p>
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
                    autoFocus
                    placeholder="Kelvin Kibiru"
                    className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                  >
                    Username
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    maxLength={64}
                    autoComplete="username"
                    placeholder="Kibiru"
                    className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-muted">
                    Required. No two people can have the same username.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="reg-role"
                    className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                  >
                    Account type
                  </label>
                  <select
                    id="reg-role"
                    value={requestedRole}
                    onChange={(e) =>
                      setRequestedRole(e.target.value as RegisterFields["role"])
                    }
                    className="mt-2 w-full border-b border-line bg-transparent pb-2 text-sm text-navy focus:border-navy focus:outline-none"
                  >
                    <option value="client">Client</option>
                    <option value="expert">Expert</option>
                  </select>
                  <p className="mt-1.5 text-[11px] text-muted">
                    Clients order transcripts. Experts work on them.
                  </p>
                </div>
              </>
            )}

            {regStep === 4 && (
              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted"
                >
                  Password
                </label>
                <div className="relative mt-2 flex items-center">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    autoFocus
                    placeholder="At least 8 characters"
                    className="w-full border-b border-line bg-transparent pb-2 pr-8 text-sm text-navy placeholder:text-muted/50 focus:border-navy focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute right-0 bottom-2 text-muted hover:text-navy"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {signInError && (
              <p role="alert" className="text-sm text-error">
                {signInError}
              </p>
            )}
            </div>

            {footer(
              <>
                <div className="text-center">
                  <button
                    type="submit"
                    disabled={signingIn}
                    className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    {signingIn
                      ? "Please wait…"
                      : regStep === 1
                        ? "Send code"
                        : regStep === 2
                          ? "Verify"
                          : regStep === 3
                            ? "Continue"
                            : "Create account"}
                  </button>
                </div>
                <p className="flex justify-center gap-4 text-center">
                  {regStep > (verified ? 3 : 2) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSignInError(null);
                        setRegStep((regStep - 1) as RegisterStep);
                      }}
                      className={cn(
                        "text-[10px] font-semibold uppercase tracking-[0.16em]",
                        footerLink,
                      )}
                    >
                      Back
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={backToSignIn}
                    className={cn(
                      "text-[10px] font-semibold uppercase tracking-[0.16em]",
                      footerLink,
                    )}
                  >
                    Back to Sign In
                  </button>
                </p>
              </>,
            )}
          </form>
        )}

        {mode === "pending" && (
          <div className={cn(stacked ? "contents" : "mt-8 space-y-6")}>
            <div
              className={cn(
                stacked ? "space-y-4 bg-surface px-6 pt-8 pb-10" : "contents",
              )}
            >
              <h1
                className={cn(
                  "font-display font-normal text-navy",
                  stacked ? "text-2xl" : "text-3xl",
                )}
              >
                {heading}
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                {pendingMessage}
              </p>
            </div>
            {footer(
              <div className="text-center">
                <button
                  type="button"
                  onClick={backToSignIn}
                  className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90"
                >
                  Back to Sign In
                </button>
              </div>,
            )}
          </div>
        )}

        {mode === "forgot" && (
          <form
            onSubmit={handleReset}
            noValidate
            className={cn(stacked ? "contents" : "mt-8 space-y-6")}
          >
            <div
              className={cn(
                stacked ? "space-y-4 bg-surface px-6 pt-8 pb-10" : "contents",
              )}
            >
              <h1
                className={cn(
                  "font-display font-normal text-navy",
                  stacked ? "text-2xl" : "text-3xl",
                )}
              >
                {heading}
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                Enter the email address on your account and we will send you a
                link to create a new password.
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
                  <p
                    id="reset-error"
                    role="alert"
                    className="mt-2 text-xs text-error"
                  >
                    {resetError}
                  </p>
                )}
              </div>
            </div>

            {footer(
              <>
                <div className="text-center">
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
                    className={cn(
                      "text-[10px] font-semibold uppercase tracking-[0.16em]",
                      footerLink,
                    )}
                  >
                    Back to Sign In
                  </button>
                </p>
              </>,
            )}
          </form>
        )}

        {mode === "sent" && (
          <div className={cn(stacked ? "contents" : "mt-8 space-y-6")}>
            <div
              className={cn(
                stacked ? "space-y-4 bg-surface px-6 pt-8 pb-10" : "contents",
              )}
            >
              <h1
                className={cn(
                  "font-display font-normal text-navy",
                  stacked ? "text-2xl" : "text-3xl",
                )}
              >
                {heading}
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                If an account exists for{" "}
                <span className="font-semibold text-navy">{sentTo}</span>, a
                password reset link is on its way. The link expires after 60
                minutes.
              </p>
              <p className="text-xs text-muted">
                Didn&apos;t get it? Check your spam folder or try again.
              </p>
            </div>

            {footer(
              <div className="flex flex-col items-center gap-4">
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
                  className={cn(
                    "text-[10px] font-semibold uppercase tracking-[0.16em]",
                    footerLink,
                  )}
                >
                  Use a different email
                </button>
              </div>,
            )}
          </div>
        )}
      </div>
    </div>
  );
}
