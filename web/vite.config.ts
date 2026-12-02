import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The console is a static single-page app. It talks to the public GenLayer
// JSON-RPC endpoint directly from the browser, so no API server is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
