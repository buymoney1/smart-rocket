import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This is a multi-user, session-driven dashboard app. Cache Components adds
  // strict per-request caching constraints that fight with live auth reads, so
  // it is disabled to keep server rendering predictable and correct.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
