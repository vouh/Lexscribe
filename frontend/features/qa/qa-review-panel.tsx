"use client";

import { useState } from "react";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { errorMessage, notifyAssignmentsChanged, workerApi } from "@/lib/api/worker";
import { errorCategoryLabel } from "@/lib/worker-labels";
import { CoverageGaps } from "@/features/editor/coverage-gaps";
import { InlineError } from "@/components/ui/states";
import type { QaReview } from "@/lib/api/worker-types";

const DIMENSIONS = [
  { key: "accuracy", label: "Critical content accuracy", weight: 40 },
  { key: "formatting", label: "Texas format & compliance", weight: 25 },
  { key: "verification", label: "Source verification & correction", weight: 20 },
  { key: "first_pass", label: "First-pass quality", weight: 15 },
] as const;

type Dim = (typeof DIMENSIONS)[number]["key"];

/** Proofreader's 100-point rubric (G3 · Reviewed). The final score is computed by the backend. */
export function QaReviewPanel({ assignmentId, version, onListen, onDone }: { assignmentId: string; version: string; onListen: (ms: number) => void; onDone: (r: QaReview) => void }) {
  const [scores, setScores] = useState<Record<Dim, string>>({ accuracy: "", formatting: "", verification: "", first_pass: "" });
  const [errors, setErrors] = useState<Record<string, number>>({});
  const [critical, setCritical] = useState(0);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [gaps, setGaps] = useState(0);
  const [gapsConfirmed, setGapsConfirmed] = useState(false);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  async function send(approve: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      const review = await workerApi.submitQaReview(assignmentId, {
        accuracy: num(scores.accuracy),
        formatting: num(scores.formatting),
        verification: num(scores.verification),
        first_pass: num(scores.first_pass),
        error_categories: errors,
        critical_errors: critical,
        notes: notes.trim() || null,
        approve,
        gaps_confirmed: gapsConfirmed,
      });
      notifyAssignmentsChanged();
      onDone(review);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>QA Review</CardTitle>
      <div className="space-y-4 text-sm">
        {DIMENSIONS.map((d) => (
          <label key={d.key} className="flex items-center justify-between gap-3">
            <span className="text-navy">
              {d.label} <span className="text-muted">({d.weight}%)</span>
            </span>
            <input
              type="number"
              min={0}
              max={100}
              inputMode="decimal"
              value={scores[d.key]}
              onChange={(e) => setScores({ ...scores, [d.key]: e.target.value })}
              className="w-20 rounded-btn border border-line bg-surface px-2 py-1 text-right"
              placeholder="0-100"
            />
          </label>
        ))}

        <fieldset>
          <legend className="mb-2 font-semibold text-navy">Errors found</legend>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(errorCategoryLabel).map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-2 text-navy-soft">
                {label}
                <input
                  type="number"
                  min={0}
                  value={errors[k] ?? 0}
                  onChange={(e) => setErrors({ ...errors, [k]: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-14 rounded-btn border border-line bg-surface px-2 py-0.5 text-right"
                />
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex items-center justify-between gap-3">
          <span className="text-navy">
            Critical errors <span className="block text-xs text-muted">Invented/missing testimony, wrong speaker, unauthorised redaction</span>
          </span>
          <input
            type="number"
            min={0}
            value={critical}
            onChange={(e) => setCritical(Math.max(0, Number(e.target.value) || 0))}
            className="w-20 rounded-btn border border-line bg-surface px-2 py-1 text-right"
          />
        </label>

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="Notes for the transcriber"
          className="w-full rounded-btn border border-line bg-surface px-3 py-2"
        />

        <CoverageGaps assignmentId={assignmentId} version={version} confirmed={gapsConfirmed} onConfirm={setGapsConfirmed} onFound={setGaps} onListen={onListen} />
        <InlineError message={message} />
        {critical > 0 && (
          <p className="text-xs font-semibold text-error">Critical errors block release. The job goes back for rework.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy || critical > 0 || (gaps > 0 && !gapsConfirmed)} onClick={() => send(true)}>
            Submit to admin
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => send(false)}>
            Return for rework
          </Button>
        </div>
      </div>
    </Card>
  );
}
