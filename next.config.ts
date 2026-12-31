import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // Self-hosted sql.js WASM eliminates external CDN origins completely!
  // Kept enforced (with 'unsafe-inline' required for Next.js App Router hydration scripts & styles).
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "worker-src 'self'",
      "frame-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

// Dedicated strict sandbox CSP for the opaque-origin Pyodide iframe.
// Zero access to parent cookies, localStorage, IndexedDB, DOM, or external origins.
const pythonSandboxHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'none'",
      "script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: https://sql-terminal-pro.vercel.app http://127.0.0.1:3102 http://localhost:3000",
      "worker-src blob:",
      "connect-src https://sql-terminal-pro.vercel.app http://127.0.0.1:3102 http://localhost:3000",
      "frame-ancestors 'self'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join("; "),
  },
];

// Public static Pyodide runtime assets require CORS * so the opaque (`null`)
// sandboxed iframe can fetch them with credentials omitted.
const pyodideAssetHeaders = [
  { key: "Access-Control-Allow-Origin", value: "*" },
  { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/sandbox/:path*",
        headers: pythonSandboxHeaders,
      },
      {
        source: "/sandbox/python-worker.js",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/vendor/pyodide/:path*",
        headers: pyodideAssetHeaders,
      },
    ];
  },
};

export default nextConfig;
