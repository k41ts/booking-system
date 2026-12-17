import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // E2E tests and the emulators use 127.0.0.1 rather than localhost.
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    // Booking grids and the dashboard render in the browser on purpose (live
    // Firestore listeners, the visitor's clock), behind <Suspense> + browser().
    // Validate instant navigation only where a segment opts in with `instant`.
    instantInsights: { validationLevel: "manual-warning" },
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
