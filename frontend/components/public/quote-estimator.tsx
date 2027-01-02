"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { PublicIcon } from "./icons";

import { CalendarDays } from "lucide-react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { formats } from "./content";
import { LoginButton } from "./public-shell";

const tiers = [
  { id: "standard", name: "Standard", delivery: "4 to 5 business days" },
  { id: "expedited", name: "Expedited", delivery: "2 business days" },
  { id: "rush", name: "Rush", delivery: "24 hours" },
  { id: "same-day", name: "Same-day", delivery: "Up to 8 hours" },
];

const DURATION_ERROR = "Enter an audio length greater than 0 and up to 10,000 minutes.";
const SPEAKERS_ERROR = "Enter a whole number of speakers between 1 and 100.";

type Pricing = {
  rate_per_audio_minute: string | null;
  configured: boolean;
  quote_rules: { tier_multipliers: Record<string, string>; surcharges: Record<string, string> };
};

const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);

const rateMoney = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);

function texasNow() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

function businessDate(days: number) {
  const date = texasNow();
  let remaining = days;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) remaining--;
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function deliveryEstimate(tier: string) {
  if (tier === "standard") return `${businessDate(4)} to ${businessDate(5)}`;
  if (tier === "expedited") return businessDate(2);
  const date = new Date(Date.now() + (tier === "rush" ? 24 : 8) * 60 * 60 * 1000);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
    timeZoneName: "short",
  });
}

/** `signedIn` points the actions at the client dashboard instead of the public site. */
export function QuoteEstimator({ initialFormat = "texas-ufm", signedIn = false }: { initialFormat?: string; signedIn?: boolean }) {
  const id = useId();
  const pricing = useResource(() => api<Pricing>("/public/pricing"));
  const [format, setFormat] = useState(formats.some((f) => f.slug === initialFormat) ? initialFormat : "texas-ufm");
  const [minutes, setMinutes] = useState("30");
  const [speakers, setSpeakers] = useState("2");
  const [quality, setQuality] = useState("good");
  const [tier, setTier] = useState("standard");
  const [accents, setAccents] = useState(false);
  const [strict, setStrict] = useState(initialFormat !== "plain-verbatim");
  const [timestamps, setTimestamps] = useState(false);

  const duration = Number(minutes);
  const speakerCount = Number(speakers);
  const validDuration = minutes.trim() !== "" && Number.isFinite(duration) && duration > 0 && duration <= 10000;
  const validSpeakers = speakers.trim() !== "" && Number.isInteger(speakerCount) && speakerCount >= 1 && speakerCount <= 100;
  const valid = validDuration && validSpeakers;

  const configured = pricing.data?.configured && pricing.data.rate_per_audio_minute != null
    ? Number(pricing.data.rate_per_audio_minute)
    : null;
  const standardRate = configured !== null && Number.isFinite(configured) && configured > 0 ? configured : 0;
  const selectedTier = tiers.find((t) => t.id === tier) ?? tiers[0];
  const rules = pricing.data?.quote_rules;
  const base = Math.round(standardRate * Number(rules?.tier_multipliers[selectedTier.id.replaceAll("-", "_")] ?? 0) * 100) / 100;
  const selectedFormat = formats.find((f) => f.slug === format) ?? formats[0];

  const lines: { label: string; rate: number }[] = [
    { label: `${selectedTier.name} transcription`, rate: base },
  ];
  if (quality === "poor") lines.push({ label: "Poor or inconsistent audio", rate: Number(rules?.surcharges.poor_audio ?? 0) });
  if (validSpeakers && speakerCount > 2) {
    lines.push({ label: `Additional speakers (${speakerCount - 2})`, rate: (speakerCount - 2) * Number(rules?.surcharges.extra_speaker ?? 0) });
  }
  if (accents) lines.push({ label: "Heavy accents or non-native speakers", rate: Number(rules?.surcharges.heavy_accents ?? 0) });
  if (strict) lines.push({ label: "Strict verbatim", rate: Number(rules?.surcharges.true_verbatim ?? 0) });
  if (timestamps) lines.push({ label: "Timestamping", rate: Number(rules?.surcharges.timestamps ?? 0) });

  const perMinute = lines.reduce((sum, line) => sum + line.rate, 0);
  const total = Math.round((perMinute * duration + Number.EPSILON) * 100) / 100;
  const ready = valid && !!pricing.data?.configured && !!rules && !pricing.error && !pricing.loading;

  const contactParams = new URLSearchParams({
    topic: "Transcription",
    format: selectedFormat.name,
    estimate: ready ? money(total) : "",
    minutes: validDuration ? minutes : "",
    turnaround: selectedTier.name,
  });

  return (
    <div className="ls-estimator">
      <form className="ls-panel ls-form" onSubmit={(e) => e.preventDefault()}>
        <div className="ls-formGrid">
          <label className="ls-field ls-full" htmlFor={`${id}-format`}>
            Transcript format
            <select id={`${id}-format`} value={format} onChange={(e) => {
                setFormat(e.target.value);
                setStrict(e.target.value !== "plain-verbatim");
              }}>
              {formats.map((f) => <option key={f.slug} value={f.slug}>{f.name}</option>)}
            </select>
          </label>
          <label className="ls-field" htmlFor={`${id}-minutes`}>
            Audio length (minutes)
            <input
              id={`${id}-minutes`}
              type="number"
              min="0.1"
              max="10000"
              step="any"
              required
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-invalid={!validDuration}
              aria-describedby={validDuration ? undefined : `${id}-minutes-error`}
            />
            {!validDuration && <span id={`${id}-minutes-error`} className="ls-fieldError">{DURATION_ERROR}</span>}
          </label>
          <label className="ls-field" htmlFor={`${id}-speakers`}>
            Number of speakers
            <input
              id={`${id}-speakers`}
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={speakers}
              onChange={(e) => setSpeakers(e.target.value)}
              aria-invalid={!validSpeakers}
              aria-describedby={validSpeakers ? undefined : `${id}-speakers-error`}
            />
            {!validSpeakers && <span id={`${id}-speakers-error`} className="ls-fieldError">{SPEAKERS_ERROR}</span>}
          </label>
          <label className="ls-field" htmlFor={`${id}-quality`}>
            Audio quality
            <select id={`${id}-quality`} value={quality} onChange={(e) => setQuality(e.target.value)}>
              <option value="good">Good audio</option>
              <option value="poor">Poor or inconsistent audio</option>
            </select>
          </label>
          <label className="ls-field" htmlFor={`${id}-tier`}>
            Turnaround
            <select id={`${id}-tier`} value={tier} onChange={(e) => setTier(e.target.value)}>
              {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.delivery})</option>)}
            </select>
          </label>
        </div>

        <fieldset className="ls-options" aria-labelledby={`${id}-options`}>
          <div id={`${id}-options`} className="ls-optionsTitle">Additional options</div>
          <label><input type="checkbox" checked={accents} onChange={(e) => setAccents(e.target.checked)} /> Heavy accents or non-native speakers</label>
          <label><input type="checkbox" checked={strict} disabled={format !== "plain-verbatim"} onChange={(e) => setStrict(e.target.checked)} /> Strict verbatim</label>
          <label><input type="checkbox" checked={timestamps} onChange={(e) => setTimestamps(e.target.checked)} /> Timestamping</label>
        </fieldset>
        <p className="ls-hint">
          {format === "plain-verbatim"
            ? "Plain Verbatim can be delivered as clean or strict verbatim."
            : `${selectedFormat.name} court records are prepared in strict verbatim.`}
        </p>
      </form>

      {ready && standardRate > 0 && (
        <div className="ls-estimateBar">
          <span>Estimated cost <strong>{money(total)}</strong></span>
          <a href={`#${id}-result`} className="ls-primary">View estimate</a>
        </div>
      )}

      <aside id={`${id}-result`} tabIndex={-1} className="ls-estimateResult" aria-live="polite" aria-label="Estimated cost">
        <span className="ls-estimateLabel">Estimated transcription cost</span>
        {pricing.loading ? (
          <p className="ls-estimateMessage">Loading current rates…</p>
        ) : pricing.error ? (
          <div>
            <p className="ls-estimateMessage" role="alert">We couldn&apos;t load current pricing. Please try again.</p>
            <button type="button" className="ls-primary" onClick={pricing.reload}>Try again</button>
          </div>
        ) : !pricing.data?.configured || !rules || standardRate <= 0 ? (
          <p className="ls-estimateMessage">Current pricing needs confirmation. Contact our team for a quote.</p>
        ) : !valid ? (
          <p className="ls-estimateMessage" role="alert">
            {!validDuration ? DURATION_ERROR : SPEAKERS_ERROR}
          </p>
        ) : (
          <>
            <div className="ls-estimateTotal">{money(total)} <span>USD</span></div>
            <p className="ls-estimateSub">{selectedFormat.name}, {duration} audio {duration === 1 ? "minute" : "minutes"}</p>
            <dl className="ls-breakdown">
              {lines.map((line) => (
                <div key={line.label}>
                  <dt>{line.label}</dt>
                  <dd>{rateMoney(line.rate)}/min</dd>
                </div>
              ))}
              <div><dt>Total rate</dt><dd>{rateMoney(perMinute)}/min</dd></div>
            </dl>
            <div className="ls-deliveryEstimate">
              <CalendarDays className="size-5" aria-hidden />
              <div>
                <span>Estimated delivery</span>
                <strong>{deliveryEstimate(tier)}</strong>
              </div>
            </div>
            <p className="ls-estimateNote">
              This is an estimate. Your final price and delivery time are confirmed with your order. Business-day estimates exclude weekends; holidays may affect delivery.
            </p>
          </>
        )}
        <div className="ls-estimateActions">
          {signedIn ? <>
            <Link href="/client/orders?new=1" className="ls-primary"><PublicIcon name="order" className="size-4" /> New order</Link>
            <Link href="/client/support" className="ls-more">Ask support about this estimate</Link>
          </> : <>
            <LoginButton><PublicIcon name="order" className="size-4" /> Order a Transcript</LoginButton>
            <Link href={`/contact?${contactParams.toString()}`} className="ls-more">Contact us about this estimate</Link>
          </>}
        </div>
      </aside>
    </div>
  );
}
