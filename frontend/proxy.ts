import { NextResponse, type NextRequest } from "next/server";

/**
 * Passes every request through. The session cookie belongs to the API host, so this server never sees it in
 * production and must not redirect on its absence. RoleGate checks the session in the browser, and the
 * backend enforces the role on every request.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function proxy(request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/client/:path*", "/worker/:path*"],
};
