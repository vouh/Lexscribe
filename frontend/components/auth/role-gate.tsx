"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { navByRole, pageNeeds, roleMeta } from "@/components/layout/nav-config";
import { Skeleton } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api/client";
import { publicApi } from "@/lib/api/public";
import { useResource } from "@/lib/api/use-resource";
import { allows, SessionProvider } from "@/lib/auth/access";
import { canAccessArea, type AppRole } from "@/lib/auth/session";

/**
 * Dashboard shell guarded by the real session (GET /api/v1/public/session).
 * No session → /login?next=<this page>. Signed in to another role's area → that role's dashboard.
 * Super admins may open every area and get the dashboard switcher in the top bar.
 *
 * The shell and page always render (so routes keep a static shell and instant navigation); the page is
 * only revealed once the session is confirmed for this area. UX only: the backend re-checks the role on
 * every request, so nothing protected loads without a valid session.
 */
export function RoleGate({ area, children }: { area: AppRole; children: ReactNode }) {
  return (
    <Suspense fallback={<div className="p-6" aria-busy="true"><Skeleton className="h-10 w-64" /><Skeleton className="mt-4 h-40 w-full" /></div>}>
      <RoleGateContent area={area}>{children}</RoleGateContent>
    </Suspense>
  );
}

function RoleGateContent({ area, children }: { area: AppRole; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // Checked again now and then, so a changed role shows without signing out.
  const { data, error } = useResource(() => publicApi.session(), [], 60_000);

  const signedOut = error instanceof ApiError && error.status === 401;
  // Nothing opens until a temporary password has been replaced. The server refuses requests until then too.
  const allowed = data !== null && !data.must_change_password && canAccessArea(data, area);
  const dashboardAreas = (["admin", "client", "worker"] as AppRole[]).filter(candidate => data !== null && canAccessArea(data, candidate));

  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (data?.must_change_password && pathname !== "/change-password") router.replace("/change-password");
    else if (data && !allowed) router.replace(data.home);
  }, [signedOut, allowed, data, pathname, router]);

  const failed = error !== null && !signedOut;
  // Staff see the pages their role covers. The menu's first page stands in for one it doesn't, such as the overview.
  const open = allowed && allows(data, pageNeeds(pathname, area));
  const firstPage = allowed && !open
    ? navByRole[area].flatMap((section) => section.items).find((item) => item.needs && allows(data, item.needs))?.href : undefined;
  const landing = pathname === roleMeta[area].home;
  useEffect(() => { if (landing && firstPage) router.replace(firstPage); }, [landing, firstPage, router]);

  return (
    <SessionProvider value={data}>
    <DashboardShell
      role={area}
      userName={allowed ? data.username : ""}
      canSwitchDashboards={allowed && dashboardAreas.length > 1}
      dashboardAreas={dashboardAreas}
    >
      {/* A CSS class, not the `hidden` attribute: React defers rendering of subtrees under `hidden`. */}
      {/* Staff pages wait for the session, so a page outside someone's role never asks for its data. */}
      {(area === "admin" ? open : true) && <div className={allowed ? undefined : "hidden"}>{children}</div>}
      {allowed && !open && !(landing && firstPage) && (
        <div className="py-16 text-center text-sm text-navy">
          <p className="font-semibold">{firstPage ? "Your role doesn't include this page." : "You don't have a role yet."}</p>
          <p className="mt-1 text-muted">{firstPage ? <>Ask a super admin if you need it, or <Link href={firstPage} className="font-semibold text-violet hover:underline">go to your first page</Link>.</> : "Ask a super admin to give you one."}</p>
        </div>
      )}
      {!allowed &&
        (failed ? (
          <p role="alert" className="py-16 text-center text-sm text-navy-soft">
            {signInError(error)}
          </p>
        ) : (
          <div className="space-y-4" aria-busy="true" aria-label="Checking your session">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        ))}
    </DashboardShell>
    </SessionProvider>
  );
}

/** Sign-in failure with the backend's code, so the card can ask for the emailed code. */
export class SignInFailure extends Error {
  code: string | null = null;
  constructor(err: unknown) {
    super(signInError(err));
    if (err instanceof ApiError) {
      try {
        this.code = (JSON.parse(err.message) as { code?: string }).code ?? null;
      } catch {
        /* not JSON */
      }
    }
  }
}

/** Readable sign-in failure from the backend's {detail} body. */
export function signInError(err: unknown): string {
  if (err instanceof ApiError) {
    try {
      const body = JSON.parse(err.message) as { detail?: unknown };
      if (typeof body.detail === "string") return body.detail;
    } catch {
      /* not JSON */
    }
    return `Sign-in failed (${err.status})`;
  }
  if (err instanceof TypeError) return "Can't reach the LexScribe server. Check your connection and try again.";
  return "We could not sign you in. Please try again.";
}
