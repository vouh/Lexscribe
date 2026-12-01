import { Scale } from "lucide-react";

export function Logo() {
  return (
    <div className="flex items-center gap-3">
      <Scale className="size-10 text-amber" strokeWidth={1.6} aria-hidden />
      <div className="leading-none">
        <p className="font-display text-2xl font-bold text-white">LexScribe</p>
        <p className="mt-1 text-[11px] tracking-[0.35em] text-on-navy">SOLUTIONS</p>
      </div>
    </div>
  );
}
