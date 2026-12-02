import type { NextConfig } from "next";

/**
 * `NEXT_OUTPUT=export` (run via `bun run build:static`) emits a fully static
 * copy of the site to `out/` that any static file server can preview — no
 * Node server, ISR or request-time publishing logic required. The normal
 * `next dev` / `next build` behaviour is unchanged.
 */
const isStaticExport = process.env.NEXT_OUTPUT === "export";

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? {
        output: "export" as const,
        // No image optimisation service behind a static build.
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
