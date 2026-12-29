"use client";

import { Badge, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { words } from "@/lib/order-labels";

type Rule = string | number | boolean | Rule[] | { [key: string]: Rule };
type Format = { transcript_type: string; label: string; rules: Record<string, Rule> };

function Values({ value }: { value: Rule }) {
  if (Array.isArray(value)) return <span>{value.map(item => typeof item === "object" ? JSON.stringify(item) : String(item)).join(" · ")}</span>;
  if (typeof value === "object" && value !== null) return <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
    {Object.entries(value).map(([key, item]) => <div key={key}><dt className="text-xs text-muted">{words(key)}</dt><dd className="mt-1 text-sm text-navy"><Values value={item} /></dd></div>)}
  </dl>;
  return <span>{typeof value === "boolean" ? value ? "Yes" : "No" : String(value)}</span>;
}

export function FormatRules() {
  const { data, error, loading, reload } = useResource(() => api<Format[]>("/admin/rules"));
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-3">{data.map(format => <Card key={format.transcript_type} className="space-y-3">
    <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-navy">{format.label}</h2><Badge tone="neutral">Read only</Badge></div>
    {Object.entries(format.rules).map(([group, value]) => <details key={group} className="rounded-btn border border-line px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-navy">{words(group)}</summary>
      <div className="mt-3 text-sm text-navy"><Values value={value} /></div>
    </details>)}
  </Card>)}</div>;
}
