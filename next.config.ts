import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O CRM vive em mmclub.pt/comercial.
  basePath: "/comercial",
  async redirects() {
    return [{ source: "/", destination: "/comercial", basePath: false, permanent: false }];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
