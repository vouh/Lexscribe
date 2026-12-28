import type { ReactNode } from "react";
import { inputClass } from "@/components/ui/data-table";
import { ASSESSMENT_TYPES, type AssessmentSet } from "@/lib/api/admin";
import { cn } from "@/lib/utils";

export type AssessmentSettings = Pick<AssessmentSet, "title" | "category" | "instructions" | "passing_score_pct" | "is_compulsory" | "is_timed" | "time_limit_minutes" | "allow_retakes" | "max_attempts">;

/** What must be fixed before the settings can be saved, or null. */
export function settingsProblem(form: AssessmentSettings): string | null {
  if (!form.title.trim()) return "Give the assessment a title.";
  if (!(form.passing_score_pct >= 1 && form.passing_score_pct <= 100)) return "The pass mark must be between 1 and 100.";
  if (form.is_timed && !((form.time_limit_minutes ?? 0) >= 1)) return "Enter the time limit in minutes.";
  if (form.allow_retakes && !(form.max_attempts >= 2)) return "Allow at least 2 attempts, or turn retakes off.";
  return null;
}

function Setting({ label, note, checked, disabled, onChange, children }: { label: string; note: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children?: ReactNode }) {
  return (
    <div className={cn("rounded-btn border p-4", checked ? "border-amber bg-amber/10" : "border-line")}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-amber" />
        <span><span className="block font-semibold">{label}</span><span className="block text-xs text-muted">{note}</span></span>
      </label>
      {children}
    </div>
  );
}

/** Every setting an assessment has. Used when creating one, from its Settings button and in the builder. */
export function SettingsFields({ form, onChange }: { form: AssessmentSettings; onChange: (patch: Partial<AssessmentSettings>) => void }) {
  const preshift = form.category === "preshift";
  return (
    <div className="grid gap-4 text-sm text-navy md:grid-cols-4">
      <label className="md:col-span-2">Title<input value={form.title} maxLength={255} onChange={(e) => onChange({ title: e.target.value })} placeholder="For example: Texas UFM basics" className={inputClass} /></label>
      <label>Purpose<select value={form.category} className={inputClass}
        onChange={(e) => onChange({ category: e.target.value, ...(e.target.value === "preshift" ? { is_timed: true, time_limit_minutes: 15 } : {}) })}>
        {Object.entries(ASSESSMENT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Pass mark (%)<input type="number" min={1} max={100} value={form.passing_score_pct || ""} onChange={(e) => onChange({ passing_score_pct: Number(e.target.value) })} className={inputClass} /></label>
      <label className="md:col-span-4">Instructions for workers (optional)<textarea rows={2} value={form.instructions} onChange={(e) => onChange({ instructions: e.target.value })} className={inputClass} /></label>
      <div className="grid items-start gap-3 md:col-span-4 md:grid-cols-3">
        <Setting label="Compulsory for everyone" note="While active, every worker must pass it before they can work." checked={form.is_compulsory} onChange={(on) => onChange({ is_compulsory: on })} />
        <Setting label="Time limit" note={preshift ? "Pre-shift is always 15 minutes." : "Workers must finish within a set time."} checked={form.is_timed} disabled={preshift}
          onChange={(on) => onChange({ is_timed: on, time_limit_minutes: on ? form.time_limit_minutes ?? 15 : null })}>
          {form.is_timed && !preshift && <label className="mt-3 block">Minutes<input type="number" min={1} max={600} value={form.time_limit_minutes ?? ""} onChange={(e) => onChange({ time_limit_minutes: Number(e.target.value) || null })} className={inputClass} /></label>}
        </Setting>
        <Setting label="Allow retakes" note="Workers who fail can try again." checked={form.allow_retakes}
          onChange={(on) => onChange({ allow_retakes: on, max_attempts: on ? Math.max(3, form.max_attempts) : 1 })}>
          {form.allow_retakes && <label className="mt-3 block">Attempts in total<input type="number" min={2} max={100} value={form.max_attempts || ""} onChange={(e) => onChange({ max_attempts: Number(e.target.value) })} className={inputClass} /></label>}
        </Setting>
      </div>
    </div>
  );
}
