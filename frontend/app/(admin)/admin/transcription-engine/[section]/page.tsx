"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import type { ComponentType } from "react";
import { ArrowLeft } from "lucide-react";
import { ENGINE_HOME, ENGINE_PAGES, type EngineSlug } from "@/lib/engine-pages";
import { useCan } from "@/lib/auth/access";
import { AiAccess } from "../_components/ai-access";
import { ClientPrice } from "../_components/client-price";
import { FormatRules } from "../_components/format-rules";
import { QuoteRulesCard } from "../_components/quote-rules";

const VIEWS: Record<EngineSlug, ComponentType> = {
  "client-price": ClientPrice, "quote-rules": QuoteRulesCard, "ai-access": AiAccess, "transcript-formats": FormatRules,
};

export default function TranscriptionEngineSection() {
  const { section } = useParams<{ section: string }>();
  const can = useCan();
  const page = ENGINE_PAGES.find(({ slug }) => slug === section);
  if (!page) notFound();
  const View = VIEWS[page.slug];
  return <div className="space-y-4">
    <Link href={ENGINE_HOME} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-navy"><ArrowLeft className="size-4" aria-hidden />Transcription Engine</Link>
    {can(...page.needs) ? <View /> : <p className="text-sm text-muted">Your role does not include this page.</p>}
  </div>;
}
