import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => (await import("../../tests/support/routeHarness")).mockSupabaseServer());

import { GET as PLANS, POST as GENERATE } from "@/app/api/fitness-plan/route";
import { GET as INSIGHTS } from "@/app/api/insights/route";
import { POST as PREVIEW } from "@/app/api/nutrition/route";
import { POST as DESCRIBE } from "@/app/api/nutrition/describe/route";
import { POST as SAVE } from "@/app/api/progress/route";
import { calorieTargetForProfile, CALORIE_TARGET_MAX } from "@/lib/calculations/calories";
import { MockProvider } from "@/lib/ai/mock";
import { setAIProviderForTests } from "@/lib/ai";
import { EMPTY_MEAL_TEXT } from "@/lib/dietaryNeeds";
import { addDays, getWeekBounds, todayInTimeZone } from "@/lib/dates";
import type { TestDb } from "../../tests/db/harness";
import { createUserWithProfile, jsonRequest, mockAI, openRouteDb, resetMockCalls, signInAs, useMockAI } from "../../tests/support/routeHarness";

let db: TestDb;
let user: string;

const call = async (res: Promise<Response> | Response) => {
  const r = await res;
  return { status: r.status, body: await r.json() };
};
const generate = (force = false) => call(GENERATE(jsonRequest("/api/fitness-plan", "POST", { force })));
const insights = () => call(INSIGHTS());
const preview = (foods: unknown) => call(PREVIEW(jsonRequest("/api/nutrition", "POST", { foods })));

const describeMeal = (text: unknown) => call(DESCRIBE(jsonRequest("/api/nutrition/describe", "POST", { text })));
const used = async (kind: string) =>
  Number((await db.admin<{ count: number }>("select count from public.ai_usage where user_id = $1 and kind = $2", [user, kind])).rows[0]?.count ?? 0);
const setProfile = (sql: string, params: unknown[] = []) => db.admin(`update public.profiles set ${sql} where user_id = $1`, [user, ...params]);

beforeAll(async () => {
  db = await openRouteDb();
}, 120_000);
afterAll(() => db?.close());

beforeEach(async () => {
  user = await createUserWithProfile(db, { timezone: "Asia/Kolkata" });
  signInAs(user);
  useMockAI("ok");
  resetMockCalls();
  await db.admin("update public.ai_limits set daily_limit = 5 where kind = 'plan'");
  await db.admin("update public.ai_limits set daily_limit = 10 where kind = 'insights'");
  await db.admin("update public.ai_limits set daily_limit = 40 where kind = 'nutrition'");
});

describe("POST /api/fitness-plan", () => {
  it("401 without a session, 400 without a profile", async () => {
    signInAs(null);
    expect((await generate()).status).toBe(401);
    signInAs(await db.createUser());
    expect((await generate()).status).toBe(400);
  });

  it("stores the computed calorie target, not the model's (regression)", async () => {
    const r = await generate();
    expect(r.status).toBe(200);
    const expected = calorieTargetForProfile(
      { age: 30, gender: "female", heightCm: 165, activityLevel: "moderately_active", fitnessGoal: "lose_weight" },
      62
    ).target;
    expect(r.body.plan.calorieTarget).toBe(expected);
    expect(r.body.plan.planJson.dailyCalorieTarget).toBe(expected);
    expect(r.body.plan.planJson.days.map((d: { day: string }) => d.day)).toEqual([
      "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    ]);
  });

  it("uses the user's week (Monday–Sunday in their time zone)", async () => {
    const r = await generate();
    expect(r.body.plan.weekStart).toBe(getWeekBounds(todayInTimeZone("Asia/Kolkata")).weekStart);
  });

  it("returns the saved plan without calling the AI unless forced", async () => {
    await generate();
    const again = await generate();
    expect(again.body.cached).toBe(true);
    expect(mockAI.calls.generateFitnessPlan).toBe(1);
  });

  it("regenerates this week's plan (regression: upsert failed RLS without an UPDATE policy)", async () => {
    const first = await generate();
    await db.admin("update public.profiles set fitness_goal = 'build_muscle' where user_id = $1", [user]);
    const second = await generate(true);
    expect(second.status).toBe(200);
    expect(second.body.cached).toBe(false);
    expect(second.body.plan.id).toBe(first.body.plan.id);
    expect(second.body.plan.goal).toBe("Build Muscle");
    expect((await call(PLANS())).body.plans).toHaveLength(1);
  });

  it("clamps the target for large very active users to the shared max", async () => {
    await db.admin(
      "update public.profiles set height_cm = 250, current_weight_kg = 350, activity_level = 'very_active', fitness_goal = 'build_muscle', age = 18, gender = 'male' where user_id = $1",
      [user]
    );
    const r = await generate();
    expect(r.status).toBe(200);
    expect(r.body.plan.calorieTarget).toBe(CALORIE_TARGET_MAX);
  });

  it("429 once the daily plan quota is used, including forced regenerations", async () => {
    await db.admin("update public.ai_limits set daily_limit = 2 where kind = 'plan'");
    expect((await generate()).status).toBe(200);
    expect((await generate(true)).status).toBe(200);
    const third = await generate(true);
    expect(third.status).toBe(429);
    expect(third.body.error).toMatch(/today's 2 AI plan generations/);
    expect(mockAI.calls.generateFitnessPlan).toBe(2);
  });

  it("returns a safe message when the AI fails or returns a 6-day plan", async () => {
    useMockAI("fail");
    const failed = await generate();
    expect(failed.status).toBe(502);
    expect(failed.body.error).toBe("The AI service is unavailable right now. Please try again shortly.");
    useMockAI("invalid");
    const invalid = await generate();
    expect(invalid.status).toBe(502);
    expect((await call(PLANS())).body.plans).toHaveLength(0);
  });

  it("maps AI rate limiting to 429", async () => {
    useMockAI("rate_limit");
    expect((await generate()).status).toBe(429);
  });
});

describe("GET /api/insights", () => {
  async function logDays(n: number) {
    const today = todayInTimeZone("Asia/Kolkata");
    for (let i = 0; i < n; i++) {
      await SAVE(jsonRequest("/api/progress", "POST", { logDate: addDays(today, -i), weightKg: 62 - i / 10, exercises: [{ exerciseName: "Walk", durationMinutes: 20, intensity: "light" }] }));
    }
  }

  it("needs a few days of data before calling the AI", async () => {
    await logDays(2);
    const r = await insights();
    expect(r.body.insights).toEqual([]);
    expect(mockAI.calls.generateInsights).toBe(0);
  });

  it("caches per user and only regenerates when logs change (regression: AI on every load)", async () => {
    await logDays(3);
    const first = await insights();
    expect(first.body.cached).toBe(false);
    const second = await insights();
    expect(second.body.cached).toBe(true);
    expect(second.body.insights).toEqual(first.body.insights);
    expect(mockAI.calls.generateInsights).toBe(1);

    await SAVE(jsonRequest("/api/progress", "POST", { logDate: todayInTimeZone("Asia/Kolkata"), weightKg: 50 }));
    expect((await insights()).body.cached).toBe(false);
    expect(mockAI.calls.generateInsights).toBe(2);
  });

  it("429 when the insights quota is exhausted", async () => {
    await logDays(3);
    await db.admin("update public.ai_limits set daily_limit = 1 where kind = 'insights'");
    await insights();
    await SAVE(jsonRequest("/api/progress", "POST", { logDate: todayInTimeZone("Asia/Kolkata"), weightKg: 50 }));
    const r = await insights();
    expect(r.status).toBe(429);
    expect(r.body.error).toMatch(/AI insight refreshes/);
  });

  it("safe error on AI failure; 401 without a session", async () => {
    await logDays(3);
    useMockAI("fail");
    const r = await insights();
    expect(r.status).toBe(502);
    expect(r.body.error).not.toMatch(/mock/);
    signInAs(null);
    expect((await insights()).status).toBe(401);
  });
});

describe("POST /api/nutrition (preview)", () => {
  it("401 / 400", async () => {
    expect((await preview([])).status).toBe(400);
    expect((await preview([{ foodName: "", quantity: 1, unit: "cup" }])).status).toBe(400);
    signInAs(null);
    expect((await preview([{ foodName: "Rice", quantity: 1, unit: "cup" }])).status).toBe(401);
  });

  it("returns per-item estimates and code-computed totals; repeated previews are cached", async () => {
    const r = await preview([{ foodName: "Rice", quantity: 1, unit: "cup" }, { foodName: "Egg", quantity: 2, unit: "piece(s)" }]);
    expect(r.status).toBe(200);
    expect(r.body.totals.calories).toBe(361);
    expect(r.body.foods[1]).toMatchObject({ foodName: "Egg", confidence: "medium" });
    await preview([{ foodName: "rice ", quantity: 1, unit: "Cup" }]);
    expect(mockAI.calls.analyzeNutrition).toBe(1);
  });

  it("429 when the nutrition quota is used up; 502 with a safe message when the AI fails", async () => {
    await db.admin("update public.ai_limits set daily_limit = 1 where kind = 'nutrition'");
    expect((await preview([{ foodName: "Rice", quantity: 1, unit: "cup" }])).status).toBe(200);
    expect((await preview([{ foodName: "Oats", quantity: 1, unit: "cup" }])).status).toBe(429);
    await db.admin("update public.ai_limits set daily_limit = 40 where kind = 'nutrition'");
    useMockAI("fail");
    const failed = await preview([{ foodName: "Dal", quantity: 1, unit: "bowl" }]);
    expect(failed.status).toBe(502);
    expect(failed.body.error).toMatch(/unavailable right now/);
  });
});

describe("failed AI calls do not use up the daily limit (regression: 4 failures locked plans for a day)", () => {
  it("plans: any number of failures up to the limit, then a success still works", async () => {
    useMockAI("fail");
    for (let i = 0; i < 4; i++) expect((await generate()).status).toBe(502);
    expect(await used("plan")).toBe(0);
    useMockAI("ok");
    expect((await generate()).status).toBe(200);
    expect(await used("plan")).toBe(1);
  });

  it("refunds stop at one day's limit, so an outage cannot be retried forever", async () => {
    await db.admin("update public.ai_limits set daily_limit = 2 where kind = 'plan'");
    useMockAI("fail");
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await generate()).status);
    expect(statuses).toEqual([502, 502, 502, 502, 429]);
  });

  it("nutrition preview, meal description and insights are refunded too", async () => {
    useMockAI("fail");
    expect((await preview([{ foodName: "Dal", quantity: 1, unit: "bowl" }])).status).toBe(502);
    expect((await describeMeal("2 eggs")).status).toBe(502);
    expect(await used("nutrition")).toBe(0);
    const today = todayInTimeZone("Asia/Kolkata");
    for (let i = 0; i < 3; i++) await SAVE(jsonRequest("/api/progress", "POST", { logDate: addDays(today, -i), weightKg: 62 }));
    expect((await insights()).status).toBe(502);
    expect(await used("insights")).toBe(0);
  });
});

describe("a plan follows the profile it was made for", () => {
  it("is replaced without force after the goal changes (regression: the old plan came back)", async () => {
    const first = await generate();
    await setProfile("fitness_goal = 'gain_weight', target_weight_kg = 66");
    const second = await generate();
    expect(second.body.cached).toBe(false);
    expect(second.body.plan.id).toBe(first.body.plan.id);
    expect(second.body.plan.goal).toBe("Gain Weight");
    expect(second.body.plan.calorieTarget).toBeGreaterThan(first.body.plan.calorieTarget);
    expect((await generate()).body.cached).toBe(true);
  });

  it.each(["dietary_preference = 'vegan'", "allergies = 'milk'", "injuries = 'sore knee'", "activity_level = 'very_active'"])(
    "is replaced after %s",
    async (change) => {
      await generate();
      await setProfile(change);
      expect((await generate()).body.cached).toBe(false);
    }
  );

  it("is kept for a small weight change or a new display name", async () => {
    await generate();
    await setProfile("current_weight_kg = 61.4, display_name = 'Mira'");
    expect((await generate()).body.cached).toBe(true);
  });

  it("plans saved before this check existed are compared by goal and calories", async () => {
    await generate();
    await db.admin("update public.fitness_plans set profile_key = null where user_id = $1", [user]);
    expect((await generate()).body.cached).toBe(true);
    await setProfile("fitness_goal = 'improve_fitness'");
    expect((await generate()).body.cached).toBe(false);
  });
});

describe("plans respect diet, allergies and low weight", () => {
  it("removes meals the model should not have suggested", async () => {
    await setProfile("dietary_preference = 'vegetarian', allergies = 'oats'");
    const { body } = await generate();
    for (const d of body.plan.planJson.days) {
      expect(d.meals.dinner).toEqual([EMPTY_MEAL_TEXT]); // mock: "Grilled chicken or paneer…"
      expect(d.meals.breakfast).toEqual([EMPTY_MEAL_TEXT]); // mock: "Oats with fruit"
      expect(d.meals.lunch).toEqual(["Dal, rice and salad"]);
    }
  });

  it("tells the model about them, and that the user is underweight", async () => {
    const provider = new MockProvider(() => "ok");
    const spy = vi.spyOn(provider, "generateFitnessPlan");
    setAIProviderForTests(provider);
    await setProfile("current_weight_kg = 40, target_weight_kg = 38, dietary_preference = 'vegan', allergies = 'milk', injuries = 'sore knee'");
    const { body } = await generate();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ underweight: true, dietaryPreference: "Vegan", allergies: "milk", injuries: "sore knee" }));
    // Maintenance, not a deficit.
    const { target, tdee } = calorieTargetForProfile({ age: 30, gender: "female", heightCm: 165, activityLevel: "moderately_active", fitnessGoal: "lose_weight" }, 40);
    expect(target).toBe(tdee);
    expect(body.plan.calorieTarget).toBe(tdee);
  });
});

describe("POST /api/nutrition/describe", () => {
  it("401 without a session, 400 for empty or very long text", async () => {
    expect((await describeMeal("  ")).status).toBe(400);
    expect((await describeMeal("x".repeat(501))).status).toBe(400);
    expect((await describeMeal(42)).status).toBe(400);
    signInAs(null);
    expect((await describeMeal("2 eggs")).status).toBe(401);
  });

  it("turns the landing-page example into food lines, and saving them needs no second AI call", async () => {
    const r = await describeMeal("2 eggs, a bowl of rice, a roti");
    expect(r.status).toBe(200);
    expect(r.body.foods).toMatchObject([
      { foodName: "eggs", quantity: 2, unit: "piece(s)", estimatedCalories: 156 },
      { foodName: "rice", quantity: 1, unit: "bowl", estimatedCalories: 205 },
      { foodName: "roti", quantity: 1, unit: "piece(s)", estimatedCalories: 120 },
    ]);
    expect(r.body.totals.calories).toBe(481);
    const foods = r.body.foods.map((f: { foodName: string; quantity: number; unit: string }) => ({ foodName: f.foodName, quantity: f.quantity, unit: f.unit }));
    const saved = await call(SAVE(jsonRequest("/api/progress", "POST", { logDate: todayInTimeZone("Asia/Kolkata"), foods })));
    expect(saved.body.totals.calories).toBe(481);
    expect(mockAI.calls.analyzeNutrition).toBe(0);
    expect(await used("nutrition")).toBe(1);
  });

  it("422 with an example when there is no food in the text", async () => {
    const r = await describeMeal("I went for a walk");
    expect(r.status).toBe(422);
    expect(r.body.error).toMatch(/No food found/);
  });

  it("keeps believable foods and names the others", async () => {
    const r = await describeMeal("2 eggs, 90 bowls of rice");
    expect(r.body.foods).toHaveLength(1);
    expect(r.body.rejected[0].message).toContain("90 bowl of rice");
    expect((await describeMeal("90 bowls of rice")).status).toBe(422);
  });

  it("429 when the nutrition limit is used up", async () => {
    await db.admin("update public.ai_limits set daily_limit = 1 where kind = 'nutrition'");
    await describeMeal("2 eggs");
    expect((await describeMeal("1 banana")).status).toBe(429);
  });
});
