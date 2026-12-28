"use client";

import { FormEvent, useEffect, useState } from "react";
import { Card, CardTitle, Button, Badge, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { Tag } from "lucide-react";
import { QuoteRulesCard } from "./quote-rules";

export function PricingView() {
  const canEdit = useCan()("finance.edit");
  const { data, error, loading, reload } = useResource(() => adminApi.paymentTiers());
  const pricing = useResource(() => adminApi.clientRate());
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [unit, setUnit] = useState("per_task");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientRate, setClientRate] = useState("");
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceMessage, setPriceMessage] = useState<string | null>(null);

  useEffect(() => {
    if (pricing.data?.rate_per_audio_minute != null) setClientRate(String(pricing.data.rate_per_audio_minute));
  }, [pricing.data?.rate_per_audio_minute]);

  async function saveClientRate(e: FormEvent) {
    e.preventDefault();
    setPriceBusy(true);
    setPriceMessage(null);
    try {
      await adminApi.setClientRate(clientRate);
      pricing.reload();
      setPriceMessage("Client rate saved. New estimates and orders use it.");
    } catch {
      setPriceMessage("Could not save the client rate.");
    } finally {
      setPriceBusy(false);
    }
  }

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
      <Card className="mb-6">
        <CardTitle>Client price per audio minute</CardTitle>
        <p className="mb-4 text-sm text-muted">This is the Texas launch quote rate. It is separate from worker pay, which admins enter on each task.</p>
        <form onSubmit={saveClientRate} className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 text-sm font-medium text-navy">
            Rate (USD / audio minute)
            <input
              type="number"
              min="0"
              placeholder="0.00"
              step="0.0001"
              value={clientRate}
              onChange={(e) => setClientRate(e.target.value)}
              readOnly={!canEdit}
              required
              className="mt-1 block w-full rounded-btn border border-line bg-surface px-3 py-2"
            />
          </label>
          {canEdit && <Button type="submit" disabled={priceBusy || !clientRate || !Number.isFinite(Number(clientRate))}>
            {priceBusy ? "Saving…" : "Save client rate"}
          </Button>}
        </form>
        {priceMessage && <p role="status" className="mt-2 text-sm text-navy">{priceMessage}</p>}
      </Card>
      <QuoteRulesCard />
      <div className="grid gap-6 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Worker pay tiers</CardTitle>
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

        {canEdit && <Card>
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
                min="0"
                placeholder="0.00"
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
        </Card>}
      </div>
    </>
  );
}
