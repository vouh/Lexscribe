"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";

type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
};

type ConfirmModalContextValue = {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
};

const ConfirmModalContext = createContext<ConfirmModalContextValue | null>(null);

export function useConfirm() {
  const ctx = useContext(ConfirmModalContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within ConfirmModalProvider");
  }
  return ctx.confirm;
}

type ActiveConfirm = ConfirmOptions & {
  resolve: (value: boolean) => void;
};

function ConfirmDialog({ active, onClose }: { active: ActiveConfirm; onClose: (ok: boolean) => void }) {
  useEffect(() => {
    const btn = document.getElementById("app-confirm-action");
    btn?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const tone = active.tone ?? "danger";

  return (
    <div
      className="fixed inset-0 z-[110] grid place-items-center bg-navy/55 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose(false);
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-confirm-title"
        aria-describedby="app-confirm-message"
        className="w-full max-w-sm rounded-card border border-line/70 bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-full ${
              tone === "danger" ? "bg-error-tint text-error" : "bg-warning-tint text-warning-ink"
            }`}
          >
            <AlertTriangle className="size-5" aria-hidden />
          </span>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => onClose(false)}
            className="rounded-full p-2 text-muted transition-colors hover:bg-cream hover:text-navy"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <h2 id="app-confirm-title" className="mt-4 font-display text-lg font-semibold text-navy">
          {active.title ?? "Please confirm"}
        </h2>
        <p id="app-confirm-message" className="mt-2 text-sm leading-relaxed text-muted">
          {active.message}
        </p>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onClose(false)}>
            {active.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            id="app-confirm-action"
            type="button"
            onClick={() => onClose(true)}
            className={tone === "danger" ? "bg-terracotta text-white hover:bg-terracotta/90" : undefined}
          >
            {active.confirmLabel ?? "Delete"}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function ConfirmModalProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const normalized: ConfirmOptions = typeof options === "string" ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      setActive({ ...normalized, resolve });
    });
  }, []);

  const close = useCallback((ok: boolean) => {
    setActive((current) => {
      current?.resolve(ok);
      return null;
    });
  }, []);

  return (
    <ConfirmModalContext.Provider value={{ confirm }}>
      {children}
      {active && <ConfirmDialog active={active} onClose={close} />}
    </ConfirmModalContext.Provider>
  );
}
