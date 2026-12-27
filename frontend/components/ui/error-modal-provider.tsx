"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CircleAlert, LockKeyhole, RefreshCw, ServerCrash, X } from "lucide-react";
import { errorMessage, errorStatus } from "@/lib/api/worker";
import { Button } from "@/components/ui/primitives";

type ActiveError = { error: unknown; onRetry?: () => void };
type ErrorModalContextValue = { showError: (error: unknown, onRetry?: () => void) => void };

const ErrorModalContext = createContext<ErrorModalContextValue | null>(null);

export function useErrorModal() {
  return useContext(ErrorModalContext);
}

function getErrorCopy(error: unknown) {
  const status = errorStatus(error);
  if (error instanceof TypeError) {
    return { title: "Can’t reach the server", message: "Check your internet connection, then try again.", icon: ServerCrash };
  }
  if (status === 401) {
    return { title: "Please sign in again", message: "Your session may have expired. Reload the page or try the request again.", icon: LockKeyhole };
  }
  if (status === 403) {
    return { title: "You don’t have access to this", message: "Your account may not have permission to view this information. Contact your administrator if you think this is a mistake.", icon: LockKeyhole };
  }
  if (status === 404) {
    return { title: "We couldn’t find that", message: "The information may have moved or is no longer available.", icon: CircleAlert };
  }
  if (status === 429) {
    return { title: "Please wait a moment", message: "There have been too many requests. Wait a little, then try again.", icon: AlertTriangle };
  }
  if (status !== null && status >= 500) {
    return { title: "The server is having trouble", message: "Your information is safe. Please try again in a moment.", icon: ServerCrash };
  }
  return { title: "Something went wrong", message: errorMessage(error), icon: AlertTriangle };
}

function getTechnicalDetails(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error, null, 2) ?? "No additional details are available.";
  } catch {
    return "No additional details are available.";
  }
}

function ErrorModal({ active, onClose }: { active: ActiveError; onClose: () => void }) {
  const copy = getErrorCopy(active.error);
  const Icon = copy.icon;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-navy/55 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-error-title"
        aria-describedby="app-error-message"
        className="w-full max-w-md rounded-card border border-line/70 bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-error-tint text-error">
            <Icon className="size-6" aria-hidden />
          </span>
          <button
            type="button"
            aria-label="Close error message"
            onClick={onClose}
            className="rounded-full p-2 text-muted transition-colors hover:bg-cream hover:text-navy"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <h2 id="app-error-title" className="mt-5 font-display text-xl font-semibold text-navy">
          {copy.title}
        </h2>
        <p id="app-error-message" className="mt-2 text-sm leading-relaxed text-muted">
          {copy.message}
        </p>

        <details className="mt-4 rounded-btn border border-line/70 px-3 py-2 text-xs text-muted">
          <summary className="cursor-pointer font-semibold text-navy">Show technical details</summary>
          <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px]">
            {getTechnicalDetails(active.error)}
          </pre>
        </details>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => window.location.reload()}>
            <RefreshCw className="size-4" aria-hidden />
            Reload page
          </Button>
          {active.onRetry && (
            <Button
              onClick={() => {
                onClose();
                active.onRetry?.();
              }}
            >
              Try again
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

export function ErrorModalProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveError | null>(null);
  const showError = useCallback((error: unknown, onRetry?: () => void) => {
    setActive((current) => (current?.error === error ? current : { error, onRetry }));
  }, []);
  const close = useCallback(() => setActive(null), []);

  return (
    <ErrorModalContext.Provider value={{ showError }}>
      {children}
      {active && <ErrorModal active={active} onClose={close} />}
    </ErrorModalContext.Provider>
  );
}
