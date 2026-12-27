"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function DashboardModal({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}
    className={`fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-card border border-line bg-surface p-0 text-navy shadow-xl backdrop:bg-black/45 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <button type="button" aria-label={`Close ${title}`} onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream"><X className="size-5" /></button>
    </div>
    <div className="p-5">{children}</div>
  </dialog>;
}
