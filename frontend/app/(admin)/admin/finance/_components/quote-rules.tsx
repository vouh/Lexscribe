"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { operationsApi, type QuoteRules } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { Can } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { words } from "@/lib/order-labels";

const GROUPS = [
  ["tier_multipliers", "Turnaround multipliers", "any"],
  ["surcharges", "Surcharges (USD per audio minute)", "0.01"],
] as const;

export function QuoteRulesCard() {
  const { data, error, loading, reload } = useResource(operationsApi.pricing);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const rules = data.quote_rules;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const read = (group: keyof QuoteRules) => Object.fromEntries(Object.keys(rules[group]).map((k) => [k, String(form.get(`${group}.${k}`))]));
    setBusy(true); setSaved(false); setFailure(null);
    try {
      await operationsApi.saveQuoteRules({ tier_multipliers: read("tier_multipliers"), surcharges: read("surcharges") });
      setSaved(true); reload();
    } catch (err) { setFailure(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Card className="mb-6">
      <CardTitle>Client quote rules</CardTitle>
      <p className="mb-4 text-sm text-muted">Used by the public estimator and new orders. Quotes already issued keep their price.</p>
      <form onSubmit={save} onChange={() => setSaved(false)} className="space-y-5 text-sm text-navy">
        {GROUPS.map(([group, title, step]) => (
          <fieldset key={group}>
            <legend className="mb-2 font-semibold">{title}</legend>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {Object.entries(rules[group]).map(([key, value]) => (
                <label key={key}>{words(key)}<input name={`${group}.${key}`} type="number" required min={group === "surcharges" ? 0 : 0.0001} step={step} defaultValue={value} className={inputClass} /></label>
              ))}
            </div>
          </fieldset>
        ))}
        <InlineError message={failure} />
        <div className="flex items-center gap-3"><Can need="finance.edit"><Button disabled={busy}>{busy ? "Saving…" : "Save quote rules"}</Button></Can>{saved && <span role="status" className="text-success-ink">Saved</span>}</div>
      </form>
    </Card>
  );
}
