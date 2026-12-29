"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Compact shared frame for errors and confirmations, with native focus trapping. */
export function FeedbackDialog({ title, message, icon, onClose, children, actions, tone = "danger" }: {
  title: string; message: string; icon: ReactNode; onClose: () => void; children?: ReactNode; actions: ReactNode; tone?: "danger" | "warning";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={ref} role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl border border-line/70 bg-surface p-0 text-navy shadow-2xl">
    <div className="px-4 pt-4 pb-3">
      <div className="flex items-start gap-3">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone === "danger" ? "bg-error-tint text-error" : "bg-warning-tint text-warning-ink"}`}>{icon}</span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id={`${id}-title`} className="text-base leading-5 font-semibold tracking-tight">{title}</h2>
          <p id={`${id}-message`} className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-5 text-muted">{message}</p>
        </div>
        <button type="button" aria-label="Close dialog" onClick={onClose} className="-mt-1 -mr-1 rounded-lg p-1.5 text-muted hover:bg-cream hover:text-navy"><X className="size-4" aria-hidden /></button>
      </div>
      {children}
    </div>
    <div className="flex flex-wrap justify-end gap-2 border-t border-line/60 bg-cream/30 px-4 py-3 [&_button]:px-3 [&_button]:py-2 [&_button]:text-xs">{actions}</div>
  </dialog>;
}
