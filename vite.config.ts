import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev: Vite serves the app on :5173 and forwards the server-side routes
// (login, session cookie, Spotify proxy, social API) to the bot server on
// :8791, so the browser sees one origin exactly like the built app.
// `process` is available in the Node config context; the web tsconfig only
// includes DOM/vite types.
declare const process: { env: Record<string, string | undefined> };
const bff = process.env.BFF_URL ?? "http://127.0.0.1:8791";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": bff,
      "/auth": bff,
      "/health": bff,
    },
  },
});
