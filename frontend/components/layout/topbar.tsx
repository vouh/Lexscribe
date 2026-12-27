"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Briefcase, ChevronDown, LayoutGrid, LogOut, ShieldCheck, User } from "lucide-react";
import { clearSession, SIGNED_OUT_URL } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { navByRole, roleMeta, topbarTitles, type Role } from "./nav-config";

const roleIcons = { admin: ShieldCheck, client: User, worker: Briefcase } as const;

export function Topbar({
  role,
  userName,
  canSwitchDashboards = false,
  onMenuClick,
}: {
  role: Role;
  userName: string;
  canSwitchDashboards?: boolean;
  onMenuClick: () => void;
}) {
  const pathname = usePathname();
  const current =
    topbarTitles
      .filter((i) => pathname.startsWith(i.href))
      .sort((a, b) => b.href.length - a.href.length)[0] ??
    navByRole[role]
      .flatMap((s) => s.items)
      .filter((i) => i.href.startsWith("/") && pathname.startsWith(i.href))
      .sort((a, b) => b.href.length - a.href.length)[0];

  const now = useNow();
  const greeting = now ? greetingFor(now.getHours()) : "Welcome";
  const dateLabel = now?.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  // Greeting uses the compulsory username (e.g. "Good morning Kibiru"). Avatar shows initials only.
  const greetingName = userName.trim();
  const initials = greetingName.slice(0, 2).toUpperCase() || "?";

  return (
    <header className="flex h-[76px] shrink-0 items-center gap-4 border-b border-line/60 bg-bg px-4 sm:px-7">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Toggle navigation"
        className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-cream/60 hover:text-navy"
      >
        <svg
          className="size-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4 6h16" />
          <path d="M9 12h11" />
          <path d="M4 18h16" />
          <path d="M6.5 9.5 4 12l2.5 2.5" />
        </svg>
      </button>

      <div className="min-w-0 leading-tight">
        <h2 className="truncate font-display text-2xl font-normal text-navy">
          {current?.label ?? roleMeta[role].label}
        </h2>
        <p className="truncate text-xs text-muted">
          {greetingName ? `${greeting} ${greetingName}` : greeting}
        </p>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        {canSwitchDashboards && <DashboardSwitcher role={role} />}

        {dateLabel && (
          <p className="hidden whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted lg:block">
            {dateLabel}
          </p>
        )}

        <ThemeToggle />

        <button
          type="button"
          aria-label="Notifications, 3 unread"
          className="relative grid size-10 shrink-0 place-items-center rounded-pill border border-line/60 bg-surface text-navy shadow-sm transition-colors hover:bg-cream"
        >
          <Bell className="size-4" />
          <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-pill bg-terracotta px-1 text-[10px] font-bold text-white">
            3
          </span>
        </button>

        <div
          className="grid size-9 shrink-0 place-items-center rounded-pill bg-sidebar text-xs font-semibold text-on-navy"
          title={greetingName || undefined}
        >
          {initials}
        </div>

        {/* TODO(auth): wire to the real sign-out action. */}
        <Link
          href={SIGNED_OUT_URL}
          onClick={() => {
            clearSession(role);
          }}
          className="inline-flex shrink-0 items-center gap-2 rounded-pill bg-terracotta px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white shadow-sm transition-opacity hover:opacity-90"
        >
          <LogOut className="size-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </Link>
      </div>
    </header>
  );
}

/** Current time for the greeting and date. Null on the server and first render, so markup never mismatches. */
function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function greetingFor(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// Super admins only: jump between the Admin, Worker and Client dashboards.
function DashboardSwitcher({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative hidden sm:block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-pill border border-line/60 bg-surface px-3.5 py-2 text-xs font-semibold text-navy shadow-sm transition-colors hover:bg-cream"
      >
        <LayoutGrid className="size-3.5" />
        <span className="whitespace-nowrap">{roleMeta[role].label}</span>
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-2 w-56 rounded-card border border-line bg-surface p-1.5 shadow-pop">
          {(Object.keys(roleMeta) as Role[]).map((r) => {
            const Icon = roleIcons[r];
            return (
              <Link
                key={r}
                role="menuitem"
                href={roleMeta[r].home}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-navy hover:bg-cream",
                  r === role && "bg-cream font-semibold",
                )}
              >
                <Icon className="size-4" />
                {roleMeta[r].label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
