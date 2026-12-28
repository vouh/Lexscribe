"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Globe, LogOut, UserRound } from "lucide-react";
import { clearSession, SIGNED_OUT_URL } from "@/lib/auth";
import { useCan } from "@/lib/auth/access";
import { workerApi } from "@/lib/api/worker";
import { useClaimCount } from "@/lib/api/use-claim-count";
import { useResource } from "@/lib/api/use-resource";
import { CountBadge } from "@/components/ui/count-badge";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { activeNavHref, navByRole, profileHrefByRole, type Role } from "./nav-config";

type SidebarProps = {
  role: Role;
  /** False until the session check finishes, so counts never load signed out. */
  signedIn: boolean;
  /** Desktop only: icon-only rail. */
  collapsed: boolean;
  /** Mobile only: slide-in drawer. */
  mobileOpen: boolean;
  onNavigate: () => void;
};

export function Sidebar({ role, signedIn, collapsed, mobileOpen, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const can = useCan();
  const sections = navByRole[role]
    .map((section) => ({ ...section, items: section.items.filter((item) => can(...(item.needs ?? []))) }))
    .filter((section) => section.items.length > 0);
  const claimCount = useClaimCount(role === "admin" && signedIn && can("tasks.view"));
  const { data: assignments, reload } = useResource(
    () => (role === "worker" ? workerApi.assignments() : Promise.resolve([])),
    [role],
  );
  const reloadRef = useRef(reload);
  useEffect(() => { reloadRef.current = reload; }, [reload]);
  const continueCount = assignments?.filter((assignment) => assignment.status === "in_progress" || assignment.status === "returned").length ?? 0;

  useEffect(() => {
    const refreshAssignments = () => reloadRef.current();
    window.addEventListener("worker:assignments-updated", refreshAssignments);
    return () => window.removeEventListener("worker:assignments-updated", refreshAssignments);
  }, []);

  const activeHref = activeNavHref(pathname, role);

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar text-on-navy transition-[transform,width] duration-200",
        "lg:static lg:z-auto lg:shrink-0 lg:translate-x-0",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
        collapsed ? "lg:w-20" : "lg:w-64",
      )}
    >
      <div className={cn("px-6 pt-6 pb-4", collapsed && "lg:flex lg:justify-center lg:px-0")}>
        <Logo compact={collapsed} />
      </div>

      <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-6" style={{ scrollbarWidth: "none" }}>
        {sections.map((section) => (
          <div key={section.title} className="mt-5">
            <p
              className={cn(
                "px-5 pb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-on-navy-muted",
                collapsed && "lg:hidden",
              )}
            >
              {section.title}
            </p>
            <ul className="space-y-1">
              {section.items.map(({ label, href, icon: Icon }) => {
                const active = href === activeHref;
                const waiting = href === "/worker/tasks" ? continueCount : href === "/admin/tasks" ? claimCount : 0;
                const waitingFor = role === "admin" ? `claim${waiting === 1 ? "" : "s"} to approve` : `task${waiting === 1 ? "" : "s"} to continue`;
                return (
                  <li
                    key={label}
                    className={cn(
                      "relative",
                      active && !collapsed ? "pl-3 pr-0" : "px-3",
                    )}
                  >
                    <Link
                      href={href}
                      title={label}
                      aria-label={waiting > 0 ? `${label}, ${waiting} ${waitingFor}` : undefined}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                      className={cn(
                        "relative flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] transition-colors",
                        collapsed && "lg:justify-center lg:rounded-btn lg:px-0",
                        active
                          ? collapsed
                            ? "rounded-btn bg-bg font-semibold text-navy"
                            : "rounded-l-full bg-bg font-semibold text-navy"
                          : "rounded-btn text-on-navy/85 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      {active && !collapsed && (
                        <>
                          <span
                            aria-hidden
                            className="pointer-events-none absolute -top-5 right-0 size-5 bg-bg"
                          >
                            <span className="block size-full rounded-br-full bg-sidebar" />
                          </span>
                          <span
                            aria-hidden
                            className="pointer-events-none absolute -bottom-5 right-0 size-5 bg-bg"
                          >
                            <span className="block size-full rounded-tr-full bg-sidebar" />
                          </span>
                        </>
                      )}
                      <Icon className="size-5 shrink-0" strokeWidth={1.8} />
                      <span className={cn("truncate", collapsed && "lg:hidden")}>{label}</span>
                      <CountBadge count={waiting} className={cn("ml-auto", collapsed && "lg:absolute lg:top-0.5 lg:right-1.5")} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <Link
          href={profileHrefByRole[role]}
          title="My Profile"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded-btn px-3 py-2 text-[13px] text-on-navy/85 hover:bg-white/5 hover:text-white",
            collapsed && "lg:justify-center lg:px-0",
          )}
        >
          <UserRound className="size-5 shrink-0" strokeWidth={1.8} />
          <span className={cn(collapsed && "lg:hidden")}>My Profile</span>
        </Link>
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          title="View Site (opens in a new tab)"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded-btn px-3 py-2 text-[13px] text-on-navy/85 hover:bg-white/5 hover:text-white",
            collapsed && "lg:justify-center lg:px-0",
          )}
        >
          <Globe className="size-5 shrink-0" strokeWidth={1.8} />
          <span className={cn(collapsed && "lg:hidden")}>View Site</span>
        </Link>
        {/* Ends the server session (clearSession) and returns to the sign-in page. */}
        <Link
          href={SIGNED_OUT_URL}
          title="Sign Out"
          onClick={() => {
            clearSession(role);
            onNavigate();
          }}
          className={cn(
            "flex items-center gap-2.5 rounded-btn px-3 py-2 text-[13px] font-semibold text-coral hover:bg-white/5",
            collapsed && "lg:justify-center lg:px-0",
          )}
        >
          <LogOut className="size-5 shrink-0" strokeWidth={1.8} />
          <span className={cn(collapsed && "lg:hidden")}>Sign Out</span>
        </Link>
      </div>
    </aside>
  );
}
