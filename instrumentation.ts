/**
 * Runs once when the Next.js server starts (not during `next build`).
 * Fails fast with a message naming any missing/invalid environment variable.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { readPublicEnv, readServerEnv } = await import("@/lib/env");
  readPublicEnv();
  readServerEnv();
}
