import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  transpilePackages: ["@studio/assets", "@studio/db", "@studio/formats", "@studio/video-spec", "@studio/contracts", "@studio/renderer-remotion"],
  images: { unoptimized: true },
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

// Gives `next dev` the same D1/R2 bindings as production, backed by local files.
// The files live at the repo root (.wrangler/state), outside apps/web, because
// writes inside the app folder make the dev server reload every open page.
initOpenNextCloudflareForDev({ persist: { path: "../../.wrangler/state/v3" } });
