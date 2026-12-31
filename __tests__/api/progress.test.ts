import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => (await import("../../tests/support/routeHarness")).mockSupabaseServer());

import { GET, POST, DELETE } from "@/app/api/progress/route";
import { POST as PREVIEW } from "@/app/api/nutrition/route";
import { addDays, todayInTimeZone } from "@/lib/dates";
import type { TestDb } from "../../tests/db/harness";
import {
  createUserWithProfile,
  jsonRequest,
  mockAI,
  openRouteDb,
  resetMockCalls,
  routeState,
  signInAs,
  useMockAI,
} from "../../tests/support/routeHarness";

let db: TestDb;
let user: string;
const D = "2026-11-20";

const RUN = { exerciseName: "Run", durationMinutes: 30, intensity: "moderate" };
const SQUATS = { exerciseName: "Squats", sets: 3, reps: 12, intensity: "vigorous" };
const RICE = { foodName: "Rice", quantity: 1, unit: "cup" };
const EGGS = { foodName: "Egg", quantity: 2, unit: "piece(s)" };

const post = async (body: unknown) => {
  const res = await POST(jsonRequest("/api/progress", "POST", body));
  return { status: res.status, body: await res.json() };
};
const getDay = async (date = D) => (await GET(jsonRequest(`/api/progress?date=${date}`, "GET"))).json();

beforeAll(async () => {
  db = await openRouteDb();
}, 120_000);
afterAll(() => db?.close());

beforeEach(async () => {
  user = await createUserWithProfile(db);
  signInAs(user);
  useMockAI("ok");
  resetMockCalls();
  await db.admin("update public.ai_limits set daily_limit = 40 where kind = 'nutrition'");
});

describe("POST /api/progress — basics", () => {
  it("401 without a session", async () => {
    signInAs(null);
    expect((await post({ logDate: D })).status).toBe(401);
  });

  it("400 on invalid input", async () => {
    expect((await post({ logDate: "2026-02-30" })).status).toBe(400);
    expect((await post({ logDate: D, foods: [{ foodName: "Rice", quantity: 0, unit: "cup" }] })).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
  });

  it("400 without a profile", async () => {
    signInAs(await db.createUser());
    expect((await post({ logDate: D, exercises: [] })).body.error).toMatch(/profile/i);
  });

  it("400 for a future date in the user's time zone (regression)", async () => {
    const tomorrow = addDays(todayInTimeZone("Asia/Kolkata"), 1);
    const r = await post({ logDate: tomorrow, exercises: [] });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/hasn't happened/);
  });

  it("saves a full day; totals are summed in code from per-item values", async () => {
    const r = await post({ logDate: D, weightKg: 61.5, exercises: [RUN, SQUATS], foods: [RICE, EGGS] });
    expect(r.status).toBe(200);
    expect(r.body.foodSaved).toBe(true);
    expect(r.body.dailyLog).toMatchObject({ logDate: D, weightKg: 61.5, caloriesConsumed: 205 + 156 });
    const burned = r.body.exercises.reduce((s: number, e: { estimatedCalories: number }) => s + e.estimatedCalories, 0);
    expect(r.body.dailyLog.caloriesBurned).toBe(burned);
    expect(burned).toBeGreaterThan(0);
    expect(r.body.foods.map((f: { foodName: string }) => f.foodName)).toEqual(["Rice", "Egg"]);
    expect(r.body.totals.calories).toBe(361);
    expect(mockAI.calls.analyzeNutrition).toBe(1);
  });

  it("writes through one save_daily_log RPC call", async () => {
    await post({ logDate: D, weightKg: 61.5, exercises: [RUN], foods: [RICE] });
    expect(routeState.lastClient?.rpcCalls.save_daily_log).toBe(1);
  });
});

describe("POST /api/progress — re-saving a day (regressions)", () => {
  beforeEach(async () => {
    await post({ logDate: D, weightKg: 61.5, exercises: [RUN, SQUATS], foods: [RICE, EGGS] });
    resetMockCalls();
  });

  it("saving only food does not zero calories_burned", async () => {
    const before = await getDay();
    const r = await post({ logDate: D, foods: [RICE] });
    expect(r.body.dailyLog.caloriesBurned).toBe(before.dailyLog.caloriesBurned);
    expect(r.body.exercises).toHaveLength(2);
    expect(r.body.dailyLog.caloriesConsumed).toBe(205);
  });

  it("saving only exercises does not zero calories_consumed", async () => {
    const r = await post({ logDate: D, exercises: [RUN] });
    expect(r.body.dailyLog.caloriesConsumed).toBe(361);
    expect(r.body.foods).toHaveLength(2);
    expect(mockAI.calls.analyzeNutrition).toBe(0);
  });

  it("saving without a weight keeps the stored weight; null clears it", async () => {
    expect((await post({ logDate: D, exercises: [RUN] })).body.dailyLog.weightKg).toBe(61.5);
    expect((await post({ logDate: D, weightKg: null })).body.dailyLog.weightKg).toBeNull();
  });

  it("the form's full state replaces the day, including removals", async () => {
    const r = await post({ logDate: D, weightKg: 61.5, exercises: [], foods: [EGGS] });
    expect(r.body.exercises).toEqual([]);
    expect(r.body.dailyLog).toMatchObject({ caloriesBurned: 0, caloriesConsumed: 156 });
  });

  it("unchanged food is not sent to the AI again", async () => {
    await post({ logDate: D, weightKg: 61.5, exercises: [RUN, SQUATS], foods: [RICE, EGGS] });
    expect(mockAI.calls.analyzeNutrition).toBe(0);
  });

  it("only new or changed food is sent to the AI", async () => {
    const spy = vi.spyOn(mockAI, "analyzeNutrition");
    await post({ logDate: D, foods: [RICE, { ...EGGS, quantity: 3 }, { foodName: "Banana", quantity: 1, unit: "piece(s)" }] });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].map((f) => `${f.quantity} ${f.foodName}`)).toEqual(["3 Egg", "1 Banana"]);
    spy.mockRestore();
  });

  it("AI failure: weight and exercises saved, previous food and total unchanged, safe warning", async () => {
    const r = await post({ logDate: D, weightKg: 60, exercises: [RUN], foods: [RICE, { foodName: "Toast [mock:fail]", quantity: 1, unit: "slice(s)" }] });
    expect(r.status).toBe(200);
    expect(r.body.foodSaved).toBe(false);
    expect(r.body.nutritionWarning).toMatch(/food list was not changed/);
    expect(r.body.nutritionWarning).not.toMatch(/mock|upstream/i);
    expect(r.body.dailyLog).toMatchObject({ weightKg: 60, caloriesConsumed: 361 });
    expect(r.body.exercises).toHaveLength(1);
    expect(r.body.foods.map((f: { foodName: string }) => f.foodName)).toEqual(["Rice", "Egg"]);
  });

  it("AI returning the wrong number of items is treated as a failure", async () => {
    useMockAI("invalid");
    const r = await post({ logDate: D, foods: [RICE, { foodName: "Apple", quantity: 1, unit: "piece(s)" }] });
    expect(r.body.foodSaved).toBe(false);
    expect(r.body.dailyLog.caloriesConsumed).toBe(361);
  });

  it("daily AI limit: 429, non-food parts saved, food untouched", async () => {
    await db.admin("update public.ai_limits set daily_limit = 1 where kind = 'nutrition'");
    await db.admin("delete from public.ai_usage where user_id = $1", [user]);
    await db.admin(
      "insert into public.ai_usage (user_id, usage_date, kind, count) values ($1, (now() at time zone 'utc')::date, 'nutrition', 1)",
      [user]
    );
    const r = await post({ logDate: D, weightKg: 59, foods: [{ foodName: "Apple", quantity: 1, unit: "piece(s)" }] });
    expect(r.status).toBe(429);
    expect(r.body.error).toMatch(/today's 1 AI nutrition estimates/);
    expect(r.body.dailyLog).toMatchObject({ weightKg: 59, caloriesConsumed: 361 });
    expect(mockAI.calls.analyzeNutrition).toBe(0);
  });

  it("a newer logged weight updates the profile's current weight", async () => {
    await db.admin("update public.profiles set updated_at = now() - interval '30 days' where user_id = $1", [user]);
    await post({ logDate: todayInTimeZone("Asia/Kolkata"), weightKg: 60.4 });
    const { rows } = await db.admin<{ w: number }>("select current_weight_kg w from public.profiles where user_id = $1", [user]);
    expect(rows[0].w).toBe(60.4);
  });
});

describe("one unbelievable food does not block the rest (regression)", () => {
  // 40 pieces of [150 kcal] oats = 6,000 kcal: allowed as a quantity, refused as an entry.
  const HUGE = { foodName: "Oat bar", quantity: 40, unit: "piece(s)" };

  it("saves the others and names the one left out", async () => {
    const r = await post({ logDate: D, weightKg: 61, foods: [RICE, HUGE, EGGS] });
    expect(r.status).toBe(200);
    expect(r.body.foodSaved).toBe(true);
    expect(r.body.canRetry).toBe(false);
    expect(r.body.rejectedFoods).toEqual([expect.objectContaining({ index: 1, foodName: "Oat bar" })]);
    expect(r.body.nutritionWarning).toContain("40 piece(s) of Oat bar comes to about 6,000 kcal");
    expect(r.body.nutritionWarning).not.toMatch(/\btry\b/i);
    expect((await getDay()).foods.map((f: { foodName: string }) => f.foodName)).toEqual(["Rice", "Egg"]);
  });

  it("keeps the stored food when nothing in the new list is believable", async () => {
    await post({ logDate: D, foods: [RICE] });
    const r = await post({ logDate: D, weightKg: 61, foods: [HUGE] });
    expect(r.body.foodSaved).toBe(false);
    expect(r.body.canRetry).toBe(false);
    expect((await getDay()).foods).toHaveLength(1);
    expect(r.body.dailyLog.weightKg).toBe(61);
  });

  it("refuses a day above 20,000 kcal in total", async () => {
    const foods = Array.from({ length: 6 }, (_, i) => ({ foodName: `Dal ${i}`, quantity: 15, unit: "bowl" }));
    const r = await post({ logDate: D, foods });
    expect(r.body.foodSaved).toBe(false);
    expect(r.body.nutritionWarning).toContain("20,700 kcal, which is too much for one day");
  });

  it("an AI failure can still be retried", async () => {
    useMockAI("fail");
    const r = await post({ logDate: D, foods: [RICE] });
    expect(r.body).toMatchObject({ foodSaved: false, canRetry: true, rejectedFoods: [] });
    expect(r.body.nutritionWarning).toMatch(/Please try again shortly\. Your weight and workout were saved/);
  });

  it("400 for 200 hours of exercise in a day", async () => {
    const r = await post({ logDate: D, exercises: Array(20).fill({ exerciseName: "Run", durationMinutes: 600, intensity: "vigorous" }) });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("200 hours");
  });
});

describe("robustness (review findings)", () => {
  it("a database error in the quota check still saves weight and exercises", async () => {
    await post({ logDate: D, weightKg: 61.5, exercises: [RUN], foods: [RICE] });
    await db.admin("alter table public.ai_limits rename to ai_limits_tmp");
    try {
      const r = await post({ logDate: D, weightKg: 60, exercises: [SQUATS], foods: [RICE, { foodName: "Apple", quantity: 1, unit: "piece(s)" }] });
      expect(r.status).toBe(200);
      expect(r.body.foodSaved).toBe(false);
      expect(r.body.dailyLog).toMatchObject({ weightKg: 60, caloriesConsumed: 205 });
      expect(r.body.exercises.map((e: { exerciseName: string }) => e.exerciseName)).toEqual(["Squats"]);
    } finally {
      await db.admin("alter table public.ai_limits_tmp rename to ai_limits");
    }
  });

  it("previewed foods with quotes, commas and parentheses are reused on save", async () => {
    const tricky = { foodName: 'Ben & Jerry\'s "Half Baked", (pint)', quantity: 1, unit: "serving" };
    expect((await PREVIEW(jsonRequest("/api/nutrition", "POST", { foods: [tricky] }))).status).toBe(200);
    expect(mockAI.calls.analyzeNutrition).toBe(1);
    const r = await post({ logDate: D, foods: [tricky] });
    expect(r.body.foodSaved).toBe(true);
    expect(mockAI.calls.analyzeNutrition).toBe(1);
  });
});

describe("nutrition preview → save reuses the estimate", () => {
  it("calls the AI once for preview and not again on save, without trusting client numbers", async () => {
    const preview = await PREVIEW(jsonRequest("/api/nutrition", "POST", { foods: [RICE] }));
    expect(preview.status).toBe(200);
    expect((await preview.json()).totals.calories).toBe(205);
    expect(mockAI.calls.analyzeNutrition).toBe(1);

    const r = await post({ logDate: D, foods: [{ ...RICE, estimatedCalories: 1 }] });
    expect(r.body.dailyLog.caloriesConsumed).toBe(205);
    expect(mockAI.calls.analyzeNutrition).toBe(1);
  });
});

describe("GET / DELETE /api/progress", () => {
  it("returns a day's entries with macros and confidence", async () => {
    await post({ logDate: D, exercises: [RUN], foods: [RICE] });
    const day = await getDay();
    expect(day.foods[0]).toMatchObject({ foodName: "Rice", confidence: "medium", proteinG: expect.any(Number) });
    expect(day.totals.calories).toBe(205);
  });

  it("returns an empty day when nothing is logged and 400 for a bad date", async () => {
    expect((await getDay("2026-01-01")).dailyLog).toBeNull();
    expect((await GET(jsonRequest("/api/progress?date=nope", "GET"))).status).toBe(400);
  });

  it("lists recent logs in the user's time zone", async () => {
    const today = todayInTimeZone("Asia/Kolkata");
    await post({ logDate: today, exercises: [RUN] });
    const body = await (await GET(jsonRequest("/api/progress?days=7", "GET"))).json();
    expect(body.dailyLogs.map((l: { logDate: string }) => l.logDate)).toContain(today);
  });

  it("deletes a day, 404 when nothing is there", async () => {
    await post({ logDate: D, exercises: [RUN], foods: [RICE] });
    expect((await DELETE(jsonRequest(`/api/progress?date=${D}`, "DELETE"))).status).toBe(200);
    expect((await getDay()).dailyLog).toBeNull();
    expect((await DELETE(jsonRequest(`/api/progress?date=${D}`, "DELETE"))).status).toBe(404);
  });

  it("cannot read or delete another user's day", async () => {
    await post({ logDate: D, exercises: [RUN] });
    signInAs(await createUserWithProfile(db));
    expect((await getDay()).dailyLog).toBeNull();
    expect((await DELETE(jsonRequest(`/api/progress?date=${D}`, "DELETE"))).status).toBe(404);
    signInAs(user);
    expect((await getDay()).dailyLog).not.toBeNull();
  });
});
