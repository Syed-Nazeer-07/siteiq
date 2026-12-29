import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "playwright-core", "@sparticuz/chromium", "nodemailer", "axe-core"],
  // The serverless browser binary and Playwright's data files are read at run time,
  // so tracing must be told about them. They are about 90 MB, so only routes that can
  // start a browser get them: a new route that runs queued work has to be added here.
  outputFileTracingIncludes: Object.fromEntries(
    [
      "/api/runs", // and everything under it
      "/api/competitors/*/snapshot",
      "/api/monitoring/*/run",
      "/api/cron/tick",
    ].map((route) => [route, ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/**/*"]])
  ),
  // A page fetched in the last half minute is shown again without asking the server.
  // Anything this browser changes drops it sooner (see lib/api-write.ts).
  experimental: {
    staleTimes: { dynamic: 30, static: 30 },
  },
  outputFileTracingRoot: path.resolve(__dirname),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may frame the app, so clicks cannot be hijacked.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
