/// <reference types="node" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * HyperFrames' player and runtime, copied as they are to `hyperframes/` in the build:
 * - the player's standalone script, which the page loads only when a composition is opened
 *   (player/useHyperframesPlayer.ts), so the page itself stays small;
 * - the runtime, which NotVid's stage server (crates/notvid/src/server/stage.rs) adds to every
 *   composition it serves: a player can't add it to a page from another origin. Same version as the player.
 */
function hyperframesFiles(): Plugin {
  const require = createRequire(import.meta.url);
  const playerDist = dirname(require.resolve("@hyperframes/player"));
  return {
    name: "notvid-hyperframes-files",
    generateBundle() {
      for (const file of ["hyperframes-player.global.js", "hyperframe.runtime.iife.js"]) {
        this.emitFile({ type: "asset", fileName: `hyperframes/${file}`, source: readFileSync(join(playerDist, file)) });
      }
    },
  };
}

// In dev, run `notvid samples --port 4747 --no-open` and `npm run dev`.
const backend = "http://127.0.0.1:4747";
// The server only answers requests addressed to itself (see crates/notvid/src/server/security.rs), so the proxy
// sends the backend's Host and Origin.
const to = { target: backend, changeOrigin: true, headers: { origin: backend } };

export default defineConfig({
  plugins: [react(), hyperframesFiles()],
  server: {
    proxy: {
      "/auth": to,
      "/api": to,
      "/media": to,
      "/snapshots": to,
      "/hyperframes": to,
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
