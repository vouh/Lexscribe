import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false,
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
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
