import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false,
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // The admin gate holds a page back until the session is known, which Next.js reports as an "Insight" on every
  // admin page in development. Only check pages that ask for it with `export const instant`.
  experimental: { instantInsights: { validationLevel: "manual-warning" } },
  async rewrites() {
    const backend = process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:8001";
    return [{ source: "/backend/:path*", destination: `${backend}/:path*` }];
  },
  // Pages that became tabs. Saved notifications and bookmarks still point at the old addresses.
  async redirects() {
    return [
      ["/admin/users", "/admin/settings?tab=users"],
      ["/admin/audit", "/admin/settings?tab=audit"],
      ["/admin/leaderboard", "/admin/workers"],
      ["/admin/work-history", "/admin/history"],
      ["/worker/work-history", "/worker/submitted"],
      ["/admin/payroll", "/admin/finance?tab=payroll"],
      ["/admin/wallets", "/admin/finance?tab=payouts"],
      ["/admin/payment-tiers", "/admin/finance?tab=pricing"],
    ].map(([source, destination]) => ({ source, destination, permanent: false }));
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
