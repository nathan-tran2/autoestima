import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import serviceWorker from "./sw-plugin.js";

// Static build for GitHub Pages (https://nathan-tran2.github.io/autoestima/).
export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorker()],
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 1200 },
});
