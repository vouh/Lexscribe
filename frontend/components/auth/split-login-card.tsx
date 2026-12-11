"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Scale, X } from "lucide-react";
import { cn } from "@/lib/utils";

type SplitLoginCardProps = {
  /** Subtitle under the logo on the dark left panel, e.g. "STAFF LOGIN" or "CLIENT PORTAL". */
  panelLabel?: string;
  /** Show the "Continue with Google" button (used on the public site modal). */
  showGoogle?: boolean;
  /** Optional close handler when rendered inside a modal overlay. */
  onClose?: () => void;
  /** Called with the entered email when the user signs in (accepts any credentials for now). */
  onSuccess: (email: string) => void;
  className?: string;
};

export function SplitLoginCard({
  panelLabel = "STAFF LOGIN",
  showGoogle = false,
  onClose,
  onSuccess,
  className,
}: SplitLoginCardProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const resolved = email.trim() || "admin@lexscribe.com";
    onSuccess(resolved);
  };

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

        <h1 className="font-display text-3xl font-normal text-navy">Sign in</h1>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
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
                placeholder="Enter any password"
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
              className="inline-flex min-w-[160px] items-center justify-center rounded-pill bg-terracotta px-8 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition-opacity hover:opacity-90"
            >
              Sign In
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

          <p className="text-center">
            <button
              type="button"
              onClick={() => onSuccess(email.trim() || "admin@lexscribe.com")}
              className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-navy"
            >
              Forgot Password?
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
