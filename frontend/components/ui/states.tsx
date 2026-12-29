"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, LogIn } from "lucide-react";
import { Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { errorMessage, errorStatus } from "@/lib/api/worker";
import { useErrorModal } from "@/components/ui/error-modal-provider";

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function LoadingCard({ rows }: { rows?: number }) {
  return (
    <Card>
      <LoadingRows rows={rows} />
    </Card>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const signedOut = errorStatus(error) === 401;
  const showError = useErrorModal()?.showError;
  const retry = useRef(onRetry);
  useEffect(() => { retry.current = onRetry; });

  useEffect(() => {
    showError?.(error, retry.current ? () => retry.current?.() : undefined);
  }, [error, showError]);

  return (
    <EmptyState
      icon={signedOut ? LogIn : AlertTriangle}
      title={signedOut ? "Sign in required" : "Couldn't load this"}
      description={errorMessage(error)}
      action={
        onRetry && !signedOut ? (
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : undefined
      }
    />
  );
}

export function ErrorCard(props: { error: unknown; onRetry?: () => void }) {
  return (
    <Card>
      <ErrorState {...props} />
    </Card>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-btn bg-error-tint px-4 py-3 text-sm text-error">
      {message}
    </p>
  );
}
