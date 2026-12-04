import { defineConfig } from "vitest/config";
import path from "path";

// Live Gemini smoke test — only meaningful with GEMINI_API_KEY set.
export default defineConfig({
  test: { environment: "node", include: ["tests/smoke/**/*.test.ts"], testTimeout: 90_000 },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
});
