import { Card } from "@/components/ui/primitives";

/** The eleven internal order statuses, grouped into the five steps an admin thinks in. */
const STEPS = [
  { label: "Intake", color: "var(--color-chart-1)", statuses: ["order_received", "intake_review"] },
  { label: "Production", color: "var(--color-chart-2)", statuses: ["eligibility_check", "assigned", "draft_in_progress"] },
  { label: "Quality review", color: "var(--color-chart-3)", statuses: ["verification", "independent_qa", "rework_required"] },
  { label: "Ready to deliver", color: "var(--color-chart-4)", statuses: ["approved_for_delivery"] },
  { label: "Delivered", color: "var(--color-chart-5)", statuses: ["delivered", "settlement_eligible"] },
];

/** Where the orders placed in the chosen period are now. */
export function OrdersByStage({ statuses }: { statuses: Record<string, number> }) {
  const steps = STEPS.map((step) => ({ ...step, value: step.statuses.reduce((sum, status) => sum + (statuses[status] ?? 0), 0) }));
  const total = steps.reduce((sum, step) => sum + step.value, 0);
  const shown = steps.filter((step) => step.value > 0);
  const gap = shown.length > 1 ? 1 : 0;

  return (
    <Card className="min-w-0">
      <h2 className="mb-4 text-sm font-semibold text-navy">Orders by stage</h2>
      <svg viewBox="0 0 120 120" className="mx-auto size-36" aria-hidden>
        <circle cx="60" cy="60" r="48" fill="none" stroke="var(--color-line-neutral)" strokeWidth="15" />
        <g transform="rotate(-90 60 60)">
          {shown.map((step, i) => {
            const before = shown.slice(0, i).reduce((sum, s) => sum + s.value, 0);
            const share = (step.value / total) * 100;
            return (
              <g key={step.label}>
                {/* The gap between parts is the card showing through, so it needs the grey ring covered first. */}
                <circle cx="60" cy="60" r="48" fill="none" stroke="var(--color-surface)" strokeWidth="16" pathLength={100} strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={-(before / total) * 100} />
                <circle cx="60" cy="60" r="48" fill="none" stroke={step.color} strokeWidth="15" pathLength={100} strokeDasharray={`${Math.max(share - gap, 0.5)} 100`} strokeDashoffset={-(before / total) * 100}>
                  <title>{`${step.label}: ${step.value} (${Math.round(share)}%)`}</title>
                </circle>
              </g>
            );
          })}
        </g>
        <text x="60" y="62" textAnchor="middle" fontSize="24" fontWeight="600" fill="var(--color-navy)">{total}</text>
        <text x="60" y="76" textAnchor="middle" fontSize="9" fill="var(--color-muted)">{total === 1 ? "order" : "orders"}</text>
      </svg>
      <ul className="mt-3 space-y-1 text-xs">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-navy">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: step.color }} />
            <span className="flex-1">{step.label}</span>
            <strong className="tabular-nums">{step.value}</strong>
            <span className="w-9 text-right tabular-nums text-muted">{total ? Math.round((step.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
