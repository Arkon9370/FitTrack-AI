import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the real app + a local Supabase stack, with the
 * deterministic mock AI. Prerequisites (see docs/SETUP.md "Tests"):
 *   npx supabase start && npx supabase db reset
 *   NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from `npx supabase status`
 *   MAILPIT_URL (default http://127.0.0.1:54324) to read confirmation emails
 *
 * The app is built and started on :3000 (E2E_PORT to change it; add that
 * origin to the Supabase redirect URLs) unless E2E_BASE_URL points elsewhere.
 * An already-running server is only reused with E2E_REUSE_SERVER=1, so tests
 * never run against some other app that happens to own the port.
 * With E2E_BASE_URL, build that server with NEXT_PUBLIC_DEMO_ENABLED=true.
 * localhost (not 127.0.0.1) matches the Supabase site_url, so email links
 * return to the same origin as the PKCE cookie.
 */
const port = process.env.E2E_PORT ?? "3000";
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 780 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: process.env.E2E_SKIP_BUILD ? "npm run start" : "npm run build && npm run start",
        url: `${baseURL}/api/health`,
        timeout: 240_000,
        reuseExistingServer: process.env.E2E_REUSE_SERVER === "1",
        env: { AI_PROVIDER: "mock", PORT: port, NEXT_PUBLIC_DEMO_ENABLED: "true" },
        stdout: "pipe",
      },
});
