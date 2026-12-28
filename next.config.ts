import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Meta's SDK is only loaded on the Integrations page for coexistence onboarding.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://connect.facebook.net`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://graph.facebook.com https://www.facebook.com",
  "frame-src 'self' https://www.facebook.com https://web.facebook.com",
  "frame-ancestors 'self'",
  "object-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` prints what every form sends, passwords included. Keep that off.
  logging: { serverFunctions: false },
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "mammoth", "unpdf"],
  // Fonts and the default logo are read from disk when a PDF or DOCX is built.
  outputFileTracingIncludes: { "/api/**": ["./assets/**"] },
  experimental: { serverActions: { bodySizeLimit: "1mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
