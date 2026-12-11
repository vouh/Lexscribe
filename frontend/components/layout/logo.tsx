import { Scale } from "lucide-react";
import { cn } from "@/lib/utils";

/** Brand mark. `compact` keeps only the icon (used when the side panel is collapsed on desktop). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Scale className="size-10 shrink-0 text-amber" strokeWidth={1.6} aria-hidden />
      <div className={cn("leading-none", compact && "lg:hidden")}>
        <p className="font-display text-2xl font-bold text-white">LexScribe</p>
        <p className="mt-1 text-[11px] tracking-[0.35em] text-on-navy">SOLUTIONS</p>
      </div>
    </div>
  );
}
