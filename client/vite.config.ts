import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative asset paths work both on GitHub Pages (/GradeCalculator/) and when Express
  // serves the build from "/". Routing is hash-based, so the page path never changes.
  base: "./",
  build: {
    // The Express server serves ../client/build
    outDir: "build",
  },
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
});
