import { defineConfig } from "vitest/config";
import path from "path";

// Accuracy benchmark against real Gemini; see evals/README.md.
export default defineConfig({
  test: { environment: "node", include: ["evals/**/*.eval.ts"], disableConsoleIntercept: true },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
});
