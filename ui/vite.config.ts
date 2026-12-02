import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, run `notvid samples --port 4747 --no-open` and `npm run dev`.
const backend = "http://127.0.0.1:4747";
// The server only answers requests addressed to itself (see crates/notvid/src/server/security.rs), so the proxy
// sends the backend's Host and Origin.
const to = { target: backend, changeOrigin: true, headers: { origin: backend } };

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/auth": to,
      "/api": to,
      "/media": to,
      "/snapshots": to,
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
