"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** One compact search control, preserving each page's existing filter behavior. */
export function FloatingSearch({ value, onChange, label = "Search", placeholder = label, onSubmit }: {
  value: string; onChange: (value: string) => void; label?: string; placeholder?: string; onSubmit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(120);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  function close() { setOpen(false); trigger.current?.focus(); }
  useEffect(() => {
    if (!open) return;
    const position = () => setTop(Math.max(8, Math.min((trigger.current?.getBoundingClientRect().bottom ?? 100) + 8, window.innerHeight - 110)));
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return <>
    <button ref={trigger} type="button" aria-label={label} title={value ? `${label}: ${value}` : label} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { setHost(trigger.current?.closest("dialog[open]") as HTMLElement | null); setTop(Math.max(8, Math.min((trigger.current?.getBoundingClientRect().bottom ?? 100) + 8, window.innerHeight - 110))); setOpen(!open); }}
      className={cn("relative grid size-10 shrink-0 place-items-center rounded-btn border border-line focus-visible:outline-2 focus-visible:outline-amber", value ? "bg-amber text-on-accent" : "bg-surface text-navy hover:bg-cream")}>
      <Search className="size-4" aria-hidden />
      {value && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-navy" aria-hidden />}
    </button>
    {open && createPortal(<div ref={panel} id={id} className="fixed left-1/2 z-[150] flex w-[42rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-amber/60 bg-[#1e234b] px-4 py-2 text-white shadow-pop focus-within:ring-2 focus-within:ring-amber/50" style={{ top }}>
      <Search className="size-5 shrink-0 text-amber" aria-hidden />
      <input autoFocus type="search" aria-label={label} placeholder={placeholder} maxLength={200} value={value} onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); onSubmit?.(); close(); } }}
        className="min-w-0 flex-1 bg-transparent py-3 text-base text-white outline-none placeholder:text-white/60" />
      {value && <button type="button" onClick={() => onChange("")} className="text-xs text-white/70 hover:text-white">Clear</button>}
      <button type="button" aria-label="Close search" onClick={close} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white"><X className="size-5" /></button>
    </div>, host ?? document.body)}
  </>;
}
