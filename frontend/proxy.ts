import { NextResponse, type NextRequest } from "next/server";

/**
 * Role-aware route guards (redirect before a page loads).
 * The backend re-checks every request; this is UX only, not security.
 * TODO(auth): read the Cognito/Auth0 session and enforce role per route group.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function proxy(request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/client/:path*", "/worker/:path*"],
};
