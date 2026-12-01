"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Home,
  LayoutGrid,
  Search,
  ShieldCheck,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { navByRole, roleMeta, type Role } from "./nav-config";

const roleIcons = { admin: ShieldCheck, client: User, worker: Briefcase } as const;

export function Topbar({ role, userName }: { role: Role; userName: string }) {
  const pathname = usePathname();
  const current = navByRole[role]
    .flatMap((s) => s.items)
    .filter((i) => i.href.startsWith("/") && pathname.startsWith(i.href))
    .sort((a, b) => b.href.length - a.href.length)[0];

  const initials = userName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2);

  return (
    <header className="flex h-[72px] items-center gap-4 border-b border-line bg-surface/80 px-6 backdrop-blur">
      <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-sm text-navy md:flex">
        <Link href={roleMeta[role].home} aria-label="Home">
          <Home className="size-5" />
        </Link>
        <ChevronRight className="size-4 text-muted" />
        <span className="capitalize">{role}</span>
        <ChevronRight className="size-4 text-muted" />
        <span className="font-medium">{current?.label ?? "Overview"}</span>
      </nav>

      <label className="mx-auto flex w-full max-w-md items-center gap-3 rounded-pill border border-line bg-surface px-4 py-2.5 text-sm">
        <Search className="size-4 text-muted" />
        <input
          type="search"
          placeholder="Search jobs, orders or glossary…"
          className="w-full bg-transparent text-navy placeholder:text-muted focus:outline-none"
        />
        <kbd className="hidden rounded-md bg-bg px-2 py-0.5 font-sans text-xs text-muted sm:block">Ctrl + K</kbd>
      </label>

      <DashboardSwitcher role={role} />

      <button
        type="button"
        aria-label="Notifications, 3 unread"
        className="relative grid size-10 place-items-center rounded-pill bg-cream text-navy hover:bg-cream-2"
      >
        <Bell className="size-5" />
        <span className="absolute -top-0.5 -right-0.5 grid size-4 place-items-center rounded-pill bg-error text-[10px] font-bold text-white">
          3
        </span>
      </button>

      <div
        className="grid size-10 shrink-0 place-items-center rounded-pill bg-navy text-sm font-semibold text-white"
        title={userName}
      >
        {initials}
      </div>
    </header>
  );
}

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
        className="flex items-center gap-2 rounded-btn border border-line bg-surface px-3 py-2.5 text-sm font-medium text-navy hover:bg-cream"
      >
        <LayoutGrid className="size-4" />
        <span className="whitespace-nowrap">{roleMeta[role].label}</span>
        <ChevronDown className="size-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-2 w-56 rounded-btn border border-line bg-surface p-1.5 shadow-pop">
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
