"use client";

import Link from "next/link";
import { redirect, useSearchParams } from "next/navigation";
import { ChevronRight, CircleDollarSign, FileText, Sparkles, Calculator, type LucideIcon } from "lucide-react";
import { ENGINE_HOME, ENGINE_PAGES, type EngineSlug } from "@/lib/engine-pages";
import { useCan } from "@/lib/auth/access";

const ICONS: Record<EngineSlug, LucideIcon> = {
  "client-price": CircleDollarSign, "quote-rules": Calculator, "ai-access": Sparkles, "transcript-formats": FileText,
};
/** Links saved while these pages were tabs. */
const OLD_TABS: Record<string, EngineSlug> = { pricing: "client-price", ai: "ai-access", formats: "transcript-formats" };

export default function TranscriptionEnginePage() {
  const can = useCan();
  const old = OLD_TABS[useSearchParams().get("tab") ?? ""];
  if (old) redirect(`${ENGINE_HOME}/${old}`);
  return <nav aria-label="Transcription Engine" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {ENGINE_PAGES.filter((page) => can(...page.needs)).map(({ slug, label }) => {
      const Icon = ICONS[slug];
      return <Link key={slug} href={`${ENGINE_HOME}/${slug}`} className="flex items-center gap-4 rounded-card border border-line/60 bg-surface p-5 font-semibold text-navy shadow-card transition-colors hover:border-amber focus-visible:outline-2 focus-visible:outline-violet">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber/15 text-amber"><Icon className="size-5" aria-hidden /></span>
        <span className="flex-1">{label}</span><ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>;
    })}
  </nav>;
}
