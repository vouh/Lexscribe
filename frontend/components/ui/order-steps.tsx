"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/** The same three steps whether a client places an order or an admin adds one. */
export const ORDER_STEPS = ["Files", "Details", "Review"];
export const LAST_STEP = ORDER_STEPS.length - 1;

/** Shows the browser's message on the first field that isn't filled in properly. */
export function checkFields(form: HTMLFormElement | null): boolean {
  for (const field of form?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? []) {
    if (field.checkValidity()) continue;
    const closed = field.closest("details");
    if (closed) closed.open = true;
    field.reportValidity();
    return false;
  }
  return true;
}

/** The window for a new order. Closing it with `open` keeps what was typed. */
export function OrderStepsModal({ title, step, open = true, busy, onClose, children }: {
  title: string; step: number; open?: boolean; busy: boolean; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const current = useRef<HTMLLIElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    const previous = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, [open]);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    ref.current?.scrollTo(0, 0);
    current.current?.focus({ preventScroll: true });
  }, [step]);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <button type="button" aria-label={`Close ${title.toLowerCase()}`} disabled={busy} onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream disabled:opacity-50"><X className="size-5" /></button>
      </header>
      <div className="p-5">
        <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Steps">
          {ORDER_STEPS.map((name, i) => (
            <li key={name} ref={i === step ? current : undefined} tabIndex={-1} aria-current={i === step ? "step" : undefined}
              className={cn("border-t-4 pt-2 text-sm outline-none", i < step ? "border-success text-navy" : i === step ? "border-amber font-semibold text-navy" : "border-line text-muted")}>{i + 1}. {name}</li>
          ))}
        </ol>
        {children}
      </div>
    </dialog>
  );
}

/** Back on the left, Next or the final button on the right. */
export function OrderStepsFooter({ step, busy, lockBack = false, disabled = false, submitLabel, onBack, children }: {
  step: number; busy: boolean; lockBack?: boolean; disabled?: boolean; submitLabel: string; onBack: () => void; children?: ReactNode;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-neutral pt-5">
    {step > 0 ? <Button type="button" variant="secondary" disabled={busy || lockBack} onClick={onBack}>Back</Button> : <span />}
    <div className="flex flex-wrap items-center gap-3">
      {children}
      {/* The second click of a double click must not skip a step or place the order. */}
      <Button type="submit" disabled={busy || disabled} onClick={(event) => { if (event.detail > 1) event.preventDefault(); }}>{step < LAST_STEP ? "Next" : submitLabel}</Button>
    </div>
  </div>;
}
