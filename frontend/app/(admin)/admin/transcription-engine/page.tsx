"use client";

import { PageTabs } from "@/components/ui/page-tabs";
import { PricingView } from "./_components/pricing-view";
import { AiAccess } from "./_components/ai-access";
import { FormatRules } from "./_components/format-rules";

const TABS = [
  { key: "pricing", label: "Pricing & pay", View: PricingView, needs: ["finance.view"] },
  { key: "ai", label: "AI access", View: AiAccess, needs: ["settings.view"] },
  { key: "formats", label: "Transcript formats", View: FormatRules, needs: ["finance.view"] },
];

export default function TranscriptionEnginePage() {
  return <PageTabs label="Transcription settings" tabs={TABS} />;
}
