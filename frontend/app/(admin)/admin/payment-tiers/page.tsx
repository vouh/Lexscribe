"use client";

import { FormEvent, useState } from "react";
import { PageHeader, Card, CardTitle, Button, Badge, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { Tag } from "lucide-react";

export default function PaymentTiersPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.paymentTiers());
  const [name, setName] = useState("");
  const [rate, setRate] = useState("25");
  const [currency, setCurrency] = useState("USD");
  const [unit, setUnit] = useState("per_task");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await adminApi.createPaymentTier({
        name: name.trim(),
        currency,
        rate: Number(rate),
        unit,
      });
      setName("");
      reload();
    } catch {
      setErr("Could not create tier.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Payment Tiers"
        description="Named worker rates. Assign tiers on worker profiles; wallets settle in the tier currency."
      />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Catalog</CardTitle>
          {loading && !data ? (
            <LoadingCard rows={3} />
          ) : error || !data ? (
            <ErrorCard error={error} onRetry={reload} />
          ) : data.length === 0 ? (
            <EmptyState icon={Tag} title="No tiers yet" description="Create Standard / Preferred / Specialist rates for transcription work." />
          ) : (
            <ul className="divide-y divide-line-neutral">
              {data.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="font-semibold text-navy">{t.name}</p>
                    <p className="text-xs text-muted">
                      {t.rate} {t.currency} / {t.unit.replace("per_", "")}
                    </p>
                  </div>
                  <Badge tone={t.is_active ? "success" : "neutral"}>{t.is_active ? "Active" : "Inactive"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>New tier</CardTitle>
          <form onSubmit={create} className="space-y-3 text-sm">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. Preferred)"
              className="w-full rounded-btn border border-line px-3 py-2"
              required
            />
            <div className="flex gap-2">
              <input
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                type="number"
                step="0.01"
                className="w-full rounded-btn border border-line px-3 py-2"
                required
              />
              <input
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                maxLength={3}
                className="w-24 rounded-btn border border-line px-3 py-2"
              />
            </div>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full rounded-btn border border-line px-3 py-2"
            >
              {["per_task", "per_hour", "per_day", "per_week", "per_month"].map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <InlineError message={err} />
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? "Creating…" : "Create tier"}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
