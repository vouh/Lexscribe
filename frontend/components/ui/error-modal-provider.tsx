"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CircleAlert, LockKeyhole, ServerCrash } from "lucide-react";
import { errorMessage, errorStatus } from "@/lib/api/worker";
import { FeedbackDialog } from "@/components/ui/feedback-dialog";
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
    return { title: "Please sign in again", message: "Your session has expired. Sign in to continue.", icon: LockKeyhole };
  }
  if (status === 403) {
    return { title: "You don’t have access to this", message: "Ask your administrator for access.", icon: LockKeyhole };
  }
  if (status === 404) {
    return { title: "We couldn’t find that", message: "This item is no longer available.", icon: CircleAlert };
  }
  if (status === 429) {
    return { title: "Please wait a moment", message: "There have been too many requests. Wait a little, then try again.", icon: AlertTriangle };
  }
  if (status !== null && status >= 500) {
    return { title: "The server is having trouble", message: "Please try again in a moment.", icon: ServerCrash };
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
  return <FeedbackDialog title={copy.title} message={copy.message} icon={<Icon className="size-4" aria-hidden />} onClose={onClose}
    actions={<>
      <Button autoFocus variant="secondary" onClick={onClose}>Close</Button>
      <Button onClick={() => { if (active.onRetry) { onClose(); active.onRetry(); } else window.location.reload(); }}>
        {active.onRetry ? "Try again" : "Reload page"}
      </Button>
    </>}>
    <details className="mt-3 ml-12 text-xs text-muted">
      <summary className="w-fit cursor-pointer hover:text-navy">Details</summary>
      <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-cream p-2 font-mono text-[11px]">{getTechnicalDetails(active.error)}</pre>
    </details>
  </FeedbackDialog>;
}

export function ErrorModalProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveError | null>(null);
  const showError = useCallback((error: unknown, onRetry?: () => void) => {
    setActive((current) => (current?.error === error ? current : { error, onRetry }));
  }, []);
  const close = useCallback(() => setActive(null), []);
  const context = useMemo(() => ({ showError }), [showError]);

  return (
    <ErrorModalContext.Provider value={context}>
      {children}
      {active && <ErrorModal active={active} onClose={close} />}
    </ErrorModalContext.Provider>
  );
}
