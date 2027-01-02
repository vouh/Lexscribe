"use client";
import { intakeReferral } from "@/lib/intake-referral";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
   * `side` — navy brand left / form right (/login).
   * `stacked` — a compact form-only card (the public site dialog, and sign-up after Google).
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

  // Switching view or step replaces the fields, so put focus on the new ones (or the title when there are none).
  const body = useRef<HTMLDivElement>(null);
  const view = `${mode}-${regStep}-${needsCode}`;
  const shownView = useRef(view);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    const find = (selector: string) => body.current?.querySelector<HTMLElement>(selector);
    (find("#login-code") ?? find("input, select") ?? find("#auth-title"))?.focus();
  }, [view]);

  // In the dialog the page behind already has its own h1.
  const Heading = stacked ? "h2" : "h1";
  const title = (
    <Heading id="auth-title" tabIndex={-1} className={cn("font-display font-semibold text-navy outline-none", stacked ? "pr-10 text-2xl" : "text-3xl")}>
      {heading}
    </Heading>
  );
  const errorBox = (message: string | null, id: string) => message && <p id={id} role="alert" className="ls-error">{message}</p>;
  const eye = (
    <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? "Hide password" : "Show password"}>
      {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
    </button>
  );
  const links = (children: ReactNode) => (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t border-line pt-3">{children}</div>
  );
  const backLink = <button type="button" onClick={backToSignIn} className="ls-textButton">Back to Sign In</button>;

  const brandName = (
    <div className="leading-none">
      <p className={cn("font-display font-bold text-white", stacked ? "text-lg" : "text-3xl")}>LexScribe</p>
      <p className={cn("text-on-navy", stacked ? "mt-1 text-[9px] tracking-[0.3em]" : "mt-1.5 text-[11px] tracking-[0.38em]")}>SOLUTIONS</p>
    </div>
  );

  const brand = stacked ? null : (
    <div
      className="relative z-10 flex flex-col items-center justify-between rounded-t-card bg-sidebar px-8 py-7 text-center text-on-navy shadow-pop md:w-[42%] md:rounded-card md:py-14 md:[clip-path:polygon(0_0,94%_0,100%_50%,94%_100%,0_100%)]"
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <Scale className="size-10 text-amber md:size-12" strokeWidth={1.6} aria-hidden />
        {brandName}
      </div>
      <p className="mt-4 text-xs font-bold tracking-[0.2em] text-amber md:mt-8">{panelLabel}</p>
    </div>
  );

  return (
    <div
      className={cn(
        "ls-auth relative flex w-full",
        stacked ? "max-w-[440px] flex-col overflow-hidden rounded-card bg-surface" : "max-w-[780px] flex-col items-stretch md:flex-row",
        className,
      )}
    >
      {brand}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in"
          className={cn("absolute top-2 right-2 z-20 grid size-11 cursor-pointer place-items-center rounded-pill", stacked ? "text-muted hover:bg-cream hover:text-navy" : "text-on-navy hover:bg-white/10")}
        >
          <X className="size-5" />
        </button>
      )}

      <div
        ref={body}
        className={cn(
          "flex flex-1 flex-col justify-center",
          stacked
            ? "px-5 pt-5 pb-5 sm:px-6"
            : "rounded-b-card border border-line bg-surface px-6 py-8 shadow-card sm:px-8 md:-ml-6 md:my-4 md:rounded-r-card md:rounded-bl-none md:pl-14 md:pr-10",
        )}
      >
        {mode === "signin" && (
          <form onSubmit={handleSignIn} className="ls-form" aria-describedby={signInError ? "signin-error" : undefined}>
            {title}
            <div className="ls-field">
              <label htmlFor="login-email">Email</label>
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
                aria-invalid={signInError && !EMAIL_PATTERN.test(email.trim()) ? true : undefined}
              />
            </div>

            <div className="ls-field">
              <label htmlFor="login-password">Password</label>
              <div className="ls-password">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder={onSignIn ? "Your password" : "Enter any password"}
                  aria-invalid={signInError && !password ? true : undefined}
                />
                {eye}
              </div>
            </div>

            {needsCode && (
              <div className="ls-field">
                <label htmlFor="login-code">Sign-in code</label>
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
                  aria-describedby="login-code-hint"
                />
                <p id="login-code-hint" className="ls-hint">We emailed you a 6-digit code. It expires in 10 minutes.</p>
                <button type="button" disabled={signingIn} onClick={() => void handleSignIn()} className="ls-textButton self-start">
                  Send a new code
                </button>
              </div>
            )}

            {errorBox(signInError, "signin-error")}

            <button type="submit" disabled={signingIn} className="ls-primary">
              {signingIn ? "Signing in…" : "Sign In"}
            </button>

            {showGoogle && (
              <button type="button" disabled={signingIn} onClick={() => void openGoogle()} className="ls-outline disabled:opacity-60">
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
            )}

            {links(
              <>
                <button type="button" onClick={openForgot} className="ls-textButton">Forgot Password?</button>
                {canSelfRegister && <button type="button" onClick={openRegister} className="ls-textButton">Create account</button>}
              </>,
            )}
          </form>
        )}

        {mode === "register" && canSelfRegister && onRegister && (
          <form onSubmit={handleRegister} className="ls-form" noValidate aria-describedby={signInError ? "register-error" : undefined}>
            {title}
            <div>
              <ol className="flex items-center gap-2" aria-label="Sign-up progress">
                {REGISTER_STEPS.map((name, i) => (
                  <li
                    key={name}
                    aria-current={regStep === i + 1 ? "step" : undefined}
                    className={cn("h-1.5 flex-1 rounded-pill transition-colors", i + 1 <= regStep ? "bg-amber" : "bg-line")}
                  >
                    <span className="sr-only">{name}</span>
                  </li>
                ))}
              </ol>
              <p className="ls-hint mt-2">Step {regStep} of 4: {REGISTER_STEPS[regStep - 1]}</p>
            </div>

            {regStep === 1 && (
              <div className="ls-field">
                <label htmlFor="reg-email">Email</label>
                <input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@lexscribe.com"
                  aria-invalid={signInError ? true : undefined}
                  aria-describedby="reg-email-hint"
                />
                <p id="reg-email-hint" className="ls-hint">We&apos;ll email you a code to confirm it&apos;s yours.</p>
              </div>
            )}

            {regStep === 2 && (
              <>
                {codeNotice && <p className="text-sm text-navy-soft" role="status">{codeNotice}</p>}
                <div className="ls-field">
                  <label htmlFor="reg-code">Verification code</label>
                  <input
                    id="reg-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="6-digit code"
                    aria-invalid={signInError ? true : undefined}
                  />
                </div>
                <p className="flex flex-wrap gap-x-5">
                  <button type="button" disabled={signingIn} onClick={() => void sendCode(true)} className="ls-textButton">Resend code</button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignInError(null);
                      setRegStep(1);
                    }}
                    className="ls-textButton"
                  >
                    Change email
                  </button>
                </p>
              </>
            )}

            {regStep === 3 && (
              <>
                <p className="text-sm break-words text-navy-soft">
                  <span className="font-semibold text-success-ink">Verified</span> {email.trim()}
                </p>
                <div className="ls-field">
                  <label htmlFor="reg-fullname">Full name</label>
                  <input
                    id="reg-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                    placeholder="Kelvin Kibiru"
                    aria-invalid={signInError && fullName.trim().length < 2 ? true : undefined}
                  />
                </div>
                <div className="ls-field">
                  <label htmlFor="reg-username">Username</label>
                  <input
                    id="reg-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    maxLength={64}
                    autoComplete="username"
                    placeholder="Kibiru"
                    aria-describedby="reg-username-hint"
                  />
                  <p id="reg-username-hint" className="ls-hint">Required. No two people can have the same username.</p>
                </div>
                <div className="ls-field">
                  <label htmlFor="reg-role">Account type</label>
                  <select
                    id="reg-role"
                    value={requestedRole}
                    onChange={(e) => setRequestedRole(e.target.value as RegisterFields["role"])}
                    aria-describedby="reg-role-hint"
                  >
                    <option value="client">Client</option>
                    <option value="expert">Expert</option>
                  </select>
                  <p id="reg-role-hint" className="ls-hint">Clients order transcripts. Experts work on them.</p>
                </div>
              </>
            )}

            {regStep === 4 && (
              <div className="ls-field">
                <label htmlFor="reg-password">Password</label>
                <div className="ls-password">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                  />
                  {eye}
                </div>
              </div>
            )}

            {errorBox(signInError, "register-error")}

            <button type="submit" disabled={signingIn} className="ls-primary">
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
            {links(
              <>
                {regStep > (verified ? 3 : 2) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSignInError(null);
                      setRegStep((regStep - 1) as RegisterStep);
                    }}
                    className="ls-textButton"
                  >
                    Back
                  </button>
                )}
                {backLink}
              </>,
            )}
          </form>
        )}

        {mode === "pending" && (
          <div className="ls-form">
            {title}
            <p className="text-[15px] leading-relaxed text-navy-soft">{pendingMessage}</p>
            <button type="button" onClick={backToSignIn} className="ls-primary">Back to Sign In</button>
          </div>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleReset} noValidate className="ls-form">
            {title}
            <p className="text-[15px] leading-relaxed text-navy-soft">
              Enter the email address on your account and we will send you a link to create a new password.
            </p>
            <div className="ls-field">
              <label htmlFor="reset-email">Email</label>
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
              />
            </div>
            {errorBox(resetError, "reset-error")}
            <button type="submit" disabled={sending} className="ls-primary">
              {sending ? "Sending…" : "Send Reset Link"}
            </button>
            {links(backLink)}
          </form>
        )}

        {mode === "sent" && (
          <div className="ls-form">
            {title}
            <p className="text-[15px] leading-relaxed text-navy-soft">
              If an account exists for <span className="font-semibold break-words text-navy">{sentTo}</span>, a password reset link is
              on its way. The link expires after 60 minutes.
            </p>
            <p className="ls-hint">Didn&apos;t get it? Check your spam folder or try again.</p>
            <button type="button" onClick={backToSignIn} className="ls-primary">Back to Sign In</button>
            {links(
              <button
                type="button"
                onClick={() => {
                  setResetEmail(sentTo);
                  setMode("forgot");
                }}
                className="ls-textButton"
              >
                Use a different email
              </button>,
            )}
          </div>
        )}
      </div>
    </div>
  );
}
