import { defineConfig } from "vitest/config";
import path from "path";

// Database tests: real local Supabase when DATABASE_URL is set, otherwise an
// in-process PGlite Postgres with every migration applied from empty.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
});
