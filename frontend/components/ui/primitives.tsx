import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------- Card ---------- */

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-card border border-line/60 bg-surface p-5 shadow-card", className)}
      {...props}
    />
  );
}

/** Card heading with the amber left marker used throughout the design. */
export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 className="flex items-center gap-3 font-display text-base font-semibold text-navy sm:text-lg">
        <span className="h-6 w-1 rounded-full bg-amber" aria-hidden />
        {children}
      </h2>
      {action}
    </div>
  );
}

/* ---------- Page header ---------- */

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="font-display text-2xl font-bold text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- Buttons ---------- */

const buttonVariants = {
  primary: "bg-amber text-on-accent hover:bg-amber-hover shadow-sm",
  secondary: "bg-surface text-navy border border-line hover:bg-cream",
  ghost: "text-terracotta hover:underline",
} as const;

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof buttonVariants }) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-btn px-5 py-3 text-sm font-semibold transition-colors disabled:opacity-50",
        buttonVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

/* ---------- Status badge ---------- */

const badgeTones = {
  success: "bg-success-tint text-success-ink",
  warning: "bg-warning-tint text-warning-ink",
  error: "bg-error-tint text-error",
  info: "bg-info-tint text-info",
  neutral: "bg-line-neutral/60 text-navy-soft",
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        badgeTones[tone],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

/* ---------- Icon tile ---------- */

export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("grid size-14 shrink-0 place-items-center rounded-tile bg-cream text-navy", className)}>
      <Icon className="size-7" strokeWidth={1.7} />
    </span>
  );
}

/* ---------- KPI stat tile ---------- */

export function StatCard({
  icon,
  label,
  value,
  trend,
  trendLabel,
  spark,
  sparkColor,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  trend: number;
  trendLabel: string;
  spark: number[];
  sparkColor: string;
}) {
  const up = trend >= 0;
  return (
    <Card className="flex items-start gap-4">
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-navy">{label}</p>
        <p className="font-display text-2xl font-bold text-navy">{value}</p>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted">
          <span className={cn("flex items-center font-semibold", up ? "text-green" : "text-error")}>
            {up ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
            {Math.abs(trend)}%
          </span>
          {trendLabel}
        </p>
      </div>
      <Sparkline data={spark} color={sparkColor} />
    </Card>
  );
}

export function Sparkline({ data, color }: { data: number[]; color: string }) {
  const w = 90;
  const h = 44;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const pts = data.map((v, i) => [
    (i / (data.length - 1)) * w,
    h - 4 - ((v - min) / (max - min || 1)) * (h - 8),
  ]);
  const line = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const id = `spark-${color.replace("#", "")}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="mt-4 hidden shrink-0 sm:block" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- Empty state ---------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <IconTile icon={icon} />
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <p className="max-w-md text-muted">{description}</p>
      {action}
    </div>
  );
}

/* ---------- Skeleton ---------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-btn bg-skeleton", className)} />;
}
