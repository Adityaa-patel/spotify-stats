import { defineConfig } from "vitest/config";

// Local config stops Vitest walking up to the web app's vite.config.ts
// (which imports Tailwind, not installed in the bot package).
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
