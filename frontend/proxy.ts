import { NextResponse, type NextRequest } from "next/server";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Session = { authenticated: true; role: "client" | "worker" | "admin" };

/**
 * Role-aware UI route guard. Every backend endpoint must still enforce authorization.
 */
export async function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEMO_AUTH === "true") {
    return NextResponse.next();
  }

  const expectedRole = request.nextUrl.pathname.startsWith("/admin")
    ? "admin"
    : request.nextUrl.pathname.startsWith("/worker") ? "worker" : "client";
  let session: Session | null = null;
  try {
    const response = await fetch(`${API_URL}/api/v1/public/auth/session`, {
      headers: { cookie: request.headers.get("cookie") ?? "" },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const value: unknown = await response.json();
      if (value && typeof value === "object" && "authenticated" in value && value.authenticated === true &&
        "role" in value && ["client", "worker", "admin"].includes(String(value.role))) {
        session = value as Session;
      }
    }
  } catch {
    // Unavailable auth service is treated as signed out.
  }
  if (session?.role === expectedRole) {
    return NextResponse.next();
  }

  const destination = expectedRole === "admin" || expectedRole === "worker" ? "/staff-login" : "/login";
  const login = new URL(destination, request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/admin/:path*", "/client/:path*", "/worker/:path*"],
};
