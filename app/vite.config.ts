import { defineConfig } from "vite";

// Relative base: the built site works from any folder (for example GitHub Pages /<repo>/).
export default defineConfig({
  base: "./",
  define: { global: "globalThis" },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
});
