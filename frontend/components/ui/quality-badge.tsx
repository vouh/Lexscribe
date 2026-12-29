import { Award, BadgeCheck, ShieldCheck, Sparkles, Sprout } from "lucide-react";
import type { Quality } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";

export const QUALITY_CATEGORIES = [
  { value: "provisional", label: "Provisional", icon: Sprout, style: "border-line bg-cream text-muted" },
  { value: "C", label: "Developing", icon: ShieldCheck, style: "border-sky/50 bg-info-tint text-info" },
  { value: "B", label: "Competent", icon: BadgeCheck, style: "border-green/30 bg-success-tint text-success-ink" },
  { value: "A", label: "Advanced", icon: Award, style: "border-violet/30 bg-violet/10 text-violet" },
  { value: "S", label: "Expert", icon: Sparkles, style: "border-amber/50 bg-warning-tint text-warning-ink" },
] as const;

export function QualityBadge({ quality, tier, className }: { quality?: Quality; tier?: string; className?: string }) {
  const category = QUALITY_CATEGORIES.find(item => item.value === (tier ?? quality?.assigned_tier ?? quality?.tier)) ?? QUALITY_CATEGORIES[0];
  const Icon = category.icon;
  return <span title={quality?.assigned_tier ? "Assigned by admin" : "Based on reviewed work"} className={cn("inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold", category.style, className)}>
    <Icon className="size-3.5" aria-hidden />{category.label}
  </span>;
}
