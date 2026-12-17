import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import serviceWorker from "./sw-plugin.js";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

// Version of public/data, added to data URLs (?v=...) so a page never mixes code from one deploy
// with model files cached from another.
const dataVersion = (() => {
  const h = createHash("sha256");
  for (const f of readdirSync("public/data").sort()) h.update(f).update(readFileSync(`public/data/${f}`));
  return h.digest("hex").slice(0, 10);
})();

// Static build for GitHub Pages (https://nathan-tran2.github.io/autoestima/).
export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorker()],
  define: { __DATA_VERSION__: JSON.stringify(dataVersion) },
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 1200 },
});
