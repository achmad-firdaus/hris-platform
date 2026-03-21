import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Monorepo: parent repo has its own package-lock.json; pin Turbopack root to this app.
  turbopack: {
    root: __dirname,
  },
  /**
   * Proxy /api/* to the Express backend so same-origin fetches to this dev server
   * (e.g. mistaken relative URLs) still hit the API. In Docker, use BACKEND_INTERNAL_URL
   * (e.g. http://backend:3000) because localhost inside the frontend container is not the API.
   */
  async rewrites() {
    const backend =
      process.env.BACKEND_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:3000";
    const origin = String(backend).replace(/\/$/, "");
    return [{ source: "/api/:path*", destination: `${origin}/api/:path*` }];
  },
};

export default nextConfig;

