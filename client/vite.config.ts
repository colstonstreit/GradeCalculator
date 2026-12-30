/// <reference types="vitest/config" />
import { basename } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Font files referenced by the @font-face rules in src/global.css
const PRELOADED_FONTS = [
  "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
  "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2",
];

/**
 * Adds <link rel="preload"> tags for the fonts so they download alongside the CSS,
 * pointing at the same URLs the @font-face rules use (hashed in builds).
 */
function preloadFonts(): Plugin {
  const fileNames = PRELOADED_FONTS.map((path) => basename(path));
  const tag = (href: string) => ({
    tag: "link",
    attrs: { rel: "preload", href, as: "font", type: "font/woff2", crossorigin: "" },
    injectTo: "head-prepend" as const,
  });

  return {
    name: "preload-fonts",
    transformIndexHtml(_html, ctx) {
      if (!ctx.bundle) {
        // Dev server: Vite serves package files straight from node_modules
        return PRELOADED_FONTS.map((path) => tag(`/node_modules/${path}`));
      }
      const emitted = Object.values(ctx.bundle).filter(
        (chunk) => chunk.type === "asset" && chunk.originalFileNames.some((name) => fileNames.some((f) => name.endsWith(f)))
      );
      if (emitted.length !== PRELOADED_FONTS.length) {
        this.warn(`Expected ${PRELOADED_FONTS.length} preloaded fonts in the bundle, found ${emitted.length}.`);
      }
      return emitted.map((asset) => tag(`./${asset.fileName}`));
    },
  };
}

export default defineConfig({
  plugins: [react(), preloadFonts()],
  // Relative asset paths work both on GitHub Pages (/GradeCalculator/) and when Express
  // serves the build from "/". Routing is hash-based, so the page path never changes.
  base: "./",
  build: {
    // The Express server serves ../client/build
    outDir: "build",
  },
  server: {
    port: 3000,
    // Let the dev server serve ../common, which client and server share
    fs: { allow: [".."] },
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
  test: {
    coverage: {
      // Includes files no test loads. ../common is counted with the server's tests.
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/lib/testFixtures.ts"],
      reporter: ["text", "json-summary"],
    },
    projects: [
      // Plain logic (*.test.ts) runs in Node
      { extends: true, test: { name: "logic", include: ["src/**/*.test.ts"], environment: "node" } },
      // Components (*.test.tsx) run in a simulated browser
      {
        extends: true,
        test: { name: "components", include: ["src/**/*.test.tsx"], environment: "jsdom", setupFiles: ["src/test/setup.ts"] },
      },
    ],
  },
});
