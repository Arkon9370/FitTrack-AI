import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { readPublicEnv, readServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — liveness + dependency check for uptime monitors and the
 * post-deploy smoke test. Reports only ok/error per check: never variable
 * names, URLs, versions, model ids or error text.
 */
export async function GET() {
  const checks: Record<string, "ok" | "error"> = { app: "ok", config: "ok", database: "ok" };

  let publicEnv;
  try {
    publicEnv = readPublicEnv();
    readServerEnv();
  } catch {
    checks.config = "error";
  }

  if (publicEnv) {
    try {
      const supabase = createServerClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        cookies: { getAll: () => [], setAll: () => {} },
      });
      // Anonymous read of a table anon cannot see: succeeds (empty) iff the API + DB answer.
      const { error } = await Promise.race([
        supabase.from("ai_limits").select("kind").limit(1),
        new Promise<{ error: Error }>((resolve) => setTimeout(() => resolve({ error: new Error("timeout") }), 5_000)),
      ]);
      if (error) checks.database = "error";
    } catch {
      checks.database = "error";
    }
  } else {
    checks.database = "error";
  }

  const ok = Object.values(checks).every((v) => v === "ok");
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", checks, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
