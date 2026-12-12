import type { NextConfig } from "next";

// In Docker, Caddy routes /api/* straight to FastAPI (so SSE streams are never buffered).
// The rewrite below only matters for `next dev` / running the web container on its own.
const API = process.env.API_INTERNAL_URL || "http://localhost:8002";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
};

export default nextConfig;
