import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => (await import("../../tests/support/routeHarness")).mockSupabaseServer());

import { POST } from "@/app/api/demo/route";
import { demoDays, demoPlan } from "@/lib/demo/sampleData";
import { todayInTimeZone } from "@/lib/dates";
import { isPlanOutdated } from "@/lib/server/plan";
import { mapFitnessPlan, mapProfile } from "@/lib/mappers";
import { ProgressInputSchema, WeeklyPlanSchema } from "@/lib/validations/schemas";
import type { TestDb } from "../../tests/db/harness";
import { createUserWithProfile, jsonRequest, openRouteDb, signInAs } from "../../tests/support/routeHarness";

let db: TestDb;
const seed = async () => {
  const res = await POST(jsonRequest("/api/demo", "POST", { timezone: "Asia/Kolkata" }));
  return { status: res.status, body: await res.json() };
};
const count = async (table: string, user: string) =>
  Number((await db.admin<{ n: number }>(`select count(*)::int as n from public.${table} where user_id = $1`, [user])).rows[0].n);

beforeAll(async () => {
  db = await openRouteDb();
}, 120_000);
afterAll(() => db?.close());
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_ENABLED", "true"));
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/demo", () => {
  it("does not exist unless the demo is enabled", async () => {
    signInAs(await db.createUser(), { anonymous: true });
    for (const v of ["", "false"]) {
      vi.stubEnv("NEXT_PUBLIC_DEMO_ENABLED", v);
      expect((await seed()).status).toBe(404);
    }
  });

  it("401 without a session; never touches a real account", async () => {
    signInAs(null);
    expect((await seed()).status).toBe(401);
    const real = await createUserWithProfile(db);
    signInAs(real);
    expect((await seed()).status).toBe(403);
    expect(await count("daily_logs", real)).toBe(0);
  });

  it("fills a new anonymous account with a profile, 12 days and an up-to-date plan", async () => {
    const user = await db.createUser();
    signInAs(user, { anonymous: true });
    expect(await seed()).toEqual({ status: 200, body: { ready: true } });
    expect(await count("daily_logs", user)).toBe(12);

    const profile = mapProfile((await db.admin("select * from public.profiles where user_id = $1", [user])).rows[0] as never);
    expect(profile.currentWeightKg).toBe(67.1); // newest weigh-in, not the first
    const plan = mapFitnessPlan((await db.admin("select * from public.fitness_plans where user_id = $1", [user])).rows[0] as never);
    expect(isPlanOutdated(plan, profile)).toBe(false);

    // Running it again changes nothing.
    expect((await seed()).status).toBe(200);
    expect(await count("daily_logs", user)).toBe(12);
  });
});

describe("sample data passes the app's own validation", () => {
  it("days and plan", () => {
    for (const d of demoDays(todayInTimeZone("UTC"))) {
      const r = ProgressInputSchema.safeParse({ logDate: d.date, weightKg: d.weightKg, exercises: d.exercises, foods: d.foods });
      expect(r.success, `${d.date} ${r.error?.message}`).toBe(true);
    }
    expect(WeeklyPlanSchema.safeParse(demoPlan(1800)).success).toBe(true);
  });
});
