import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { fillIndexHtml } from "./src/lib/siteMeta";

/**
 * Fills index.html's link-preview addresses and noscript link at build time:
 * VITE_SITE_URL is the Pages address (absolute), VITE_REPO_URL the repository.
 */
function siteMeta(): Plugin {
  return {
    name: "paper-trail-site-meta",
    // "pre": before Vite reads the page's links, which a bare placeholder would upset
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        fillIndexHtml(html, { siteUrl: process.env.VITE_SITE_URL, repoUrl: process.env.VITE_REPO_URL }),
    },
  };
}

export default defineConfig({
  plugins: [react(), siteMeta()],
  // Relative asset URLs so the built site works from any path.
  base: "./",
  define: {
    // Header and footer links. Set VITE_REPO_URL at build time; "#" when it is not set.
    __REPO_URL__: JSON.stringify(process.env.VITE_REPO_URL ?? "#"),
  },
  server: {
    // Only used by the dev server; the built site never calls the API unless
    // it happens to be served next to a running one.
    proxy: { "/api": "http://127.0.0.1:8765" },
  },
  resolve: {
    alias: {
      // tests/fixtures lives one level above web/.
      "@@fixtures": fileURLToPath(new URL("../tests/fixtures", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/__tests__/setup.ts",
  },
});
