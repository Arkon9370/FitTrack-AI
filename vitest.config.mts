import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["__tests__/**/*.test.ts"],
    env: { AI_PROVIDER: "mock" },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
      // Next resolves this marker at build time; in unit tests it is a no-op.
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
});
