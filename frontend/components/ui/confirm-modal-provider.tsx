"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { FeedbackDialog } from "@/components/ui/feedback-dialog";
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
  const danger = (active.tone ?? "danger") === "danger";
  const Icon = danger ? Trash2 : AlertTriangle;
  return <FeedbackDialog title={active.title ?? "Please confirm"} message={active.message} tone={danger ? "danger" : "warning"} icon={<Icon className="size-4" aria-hidden />} onClose={() => onClose(false)}
    actions={<>
      <Button autoFocus type="button" variant="secondary" onClick={() => onClose(false)}>{active.cancelLabel ?? "Cancel"}</Button>
      <Button id="app-confirm-action" type="button" onClick={() => onClose(true)} className={danger ? "bg-terracotta! text-white! hover:bg-terracotta/90!" : undefined}>
        {active.confirmLabel ?? (danger ? "Delete" : "Continue")}
      </Button>
    </>} />;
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
