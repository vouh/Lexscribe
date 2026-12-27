"use client";

import { Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { operationsApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { words } from "@/lib/order-labels";

function Value({ value }: { value: unknown }) {
  if (Array.isArray(value)) return <ul className="list-disc space-y-1 pl-5">{value.map((v, i) => <li key={i}><Value value={v} /></li>)}</ul>;
  if (value && typeof value === "object")
    return <dl className="space-y-1.5">{Object.entries(value).map(([k, v]) => (
      <div key={k} className="grid gap-x-4 sm:grid-cols-[14rem_1fr]"><dt className="text-muted">{words(k)}</dt><dd><Value value={v} /></dd></div>
    ))}</dl>;
  return <>{typeof value === "boolean" ? (value ? "Yes" : "No") : String(value ?? "—")}</>;
}

export default function RulesPage() {
  const { data, error, loading, reload } = useResource(operationsApi.rules);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">These rules drive the editor, the format checks, the exported files and the onboarding test. They are versioned with the application, so this page is read-only.</p>
      {data.map((spec) => (
        <Card key={spec.transcript_type}>
          <CardTitle action={<span className="text-xs text-muted">Version {spec.version}</span>}>{spec.label}</CardTitle>
          <p className="mb-3 text-sm text-muted">Source: {spec.source}</p>
          {Object.entries(spec.rules).map(([section, value]) => (
            <details key={section} className="border-t border-line-neutral py-3 text-sm text-navy"><summary className="cursor-pointer font-semibold">{words(section)}</summary><div className="mt-3"><Value value={value} /></div></details>
          ))}
        </Card>
      ))}
    </div>
  );
}
