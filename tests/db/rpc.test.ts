import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openTestDb, pgError, type Queryable, type TestDb } from "./harness";

let db: TestDb;
let userA: string;
let userB: string;

const PROFILE_INSERT = `insert into public.profiles
  (user_id, age, gender, height_cm, current_weight_kg, target_weight_kg, activity_level, fitness_goal)
  values ($1, 30, 'female', 165, 62, 58, 'moderately_active', 'lose_weight')`;

const EX = [
  { exercise_name: "Run", sets: null, reps: null, duration_minutes: 30, intensity: "moderate", estimated_calories: 200 },
  { exercise_name: "Squats", sets: 3, reps: 12, duration_minutes: null, intensity: "vigorous", estimated_calories: 50 },
];
const FOOD = [
  { food_name: "Rice", quantity: 1, unit: "cup", estimated_calories: 205, protein_g: 4.3, carbohydrates_g: 44.5, fat_g: 0.4, confidence: "medium" },
  { food_name: "Egg", quantity: 2, unit: "piece(s)", estimated_calories: 156, protein_g: 12.6, carbohydrates_g: 1.2, fat_g: 10.6, confidence: "high" },
];

interface SaveArgs {
  date: string;
  updateWeight: boolean;
  weight: number | null;
  exercises: unknown[] | null;
  foods: unknown[] | null;
}

function save(q: Queryable, a: SaveArgs) {
  return q<{ id: string; weight_kg: string | null; calories_consumed: number; calories_burned: number }>(
    "select * from public.save_daily_log($1::date, $2, $3, $4::jsonb, $5::jsonb)",
    [a.date, a.updateWeight, a.weight, a.exercises && JSON.stringify(a.exercises), a.foods && JSON.stringify(a.foods)]
  );
}

async function day(userId: string, date: string) {
  const log = (
    await db.admin<{ id: string; weight_kg: string | null; calories_consumed: number; calories_burned: number }>(
      "select * from public.daily_logs where user_id = $1 and log_date = $2",
      [userId, date]
    )
  ).rows[0];
  if (!log) return null;
  const ex = (await db.admin<{ exercise_name: string; position: number }>(
    "select exercise_name, position from public.exercises where daily_log_id = $1 order by position", [log.id])).rows;
  const food = (await db.admin<{ food_name: string; position: number }>(
    "select food_name, position from public.food_entries where daily_log_id = $1 order by position", [log.id])).rows;
  return { ...log, weight: log.weight_kg === null ? null : Number(log.weight_kg), ex: ex.map((e) => e.exercise_name), food: food.map((f) => f.food_name) };
}

const D = "2026-11-20";

beforeAll(async () => {
  db = await openTestDb();
  userA = await db.createUser();
  userB = await db.createUser();
  await db.as(userA, (q) => q(PROFILE_INSERT, [userA]));
  await db.as(userB, (q) => q(PROFILE_INSERT, [userB]));
}, 120_000);

afterAll(async () => {
  if (!db) return;
  // Leave a real local Supabase as we found it: test users cascade-delete.
  await db.admin("delete from auth.users where id in ($1, $2)", [userA, userB]);
  await db.admin("update public.ai_limits set daily_limit = 5 where kind = 'plan'");
  await db.close();
});

beforeEach(async () => {
  // Start every case from a full day: weight + 2 exercises + 2 foods.
  await db.admin("delete from public.daily_logs where user_id in ($1, $2)", [userA, userB]);
  await db.as(userA, (q) => save(q, { date: D, updateWeight: true, weight: 61.5, exercises: EX, foods: FOOD }));
});

describe("save_daily_log — re-saving a day (regressions from POST /api/progress)", () => {
  it("stores the full day with totals from child rows", async () => {
    const d = await day(userA, D);
    expect(d).toMatchObject({ weight: 61.5, calories_burned: 250, calories_consumed: 361, ex: ["Run", "Squats"], food: ["Rice", "Egg"] });
  });

  it("saving only food keeps the exercises and calories_burned", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: null, foods: [FOOD[0]] }));
    expect(await day(userA, D)).toMatchObject({ calories_burned: 250, calories_consumed: 205, ex: ["Run", "Squats"], food: ["Rice"] });
  });

  it("saving only exercises keeps the food and calories_consumed", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: [EX[0]], foods: null }));
    expect(await day(userA, D)).toMatchObject({ calories_burned: 200, calories_consumed: 361, ex: ["Run"], food: ["Rice", "Egg"] });
  });

  it("saving without a weight keeps the stored weight", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: EX, foods: FOOD }));
    expect((await day(userA, D))?.weight).toBe(61.5);
  });

  it("an intentional weight removal clears it", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: true, weight: null, exercises: EX, foods: FOOD }));
    expect((await day(userA, D))?.weight).toBeNull();
  });

  it("AI failure path (foods = null) leaves previous food and its total unchanged while saving the rest", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: true, weight: 60, exercises: [EX[1]], foods: null }));
    expect(await day(userA, D)).toMatchObject({ weight: 60, calories_burned: 50, calories_consumed: 361, ex: ["Squats"], food: ["Rice", "Egg"] });
  });

  it("empty arrays are intentional removals", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: [], foods: [] }));
    expect(await day(userA, D)).toMatchObject({ calories_burned: 0, calories_consumed: 0, ex: [], food: [] });
  });

  it("keeps input order via position", async () => {
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: [EX[1], EX[0]], foods: [FOOD[1], FOOD[0]] }));
    expect(await day(userA, D)).toMatchObject({ ex: ["Squats", "Run"], food: ["Egg", "Rice"] });
  });

  it("is atomic: a failing child insert rolls back the weight change and deletions", async () => {
    const bad = [{ ...EX[0], intensity: "extreme" }];
    const err = await pgError(() =>
      db.as(userA, (q) => save(q, { date: D, updateWeight: true, weight: 70, exercises: bad, foods: [] }))
    );
    expect(err?.message).toMatch(/check constraint/i);
    expect(await day(userA, D)).toMatchObject({ weight: 61.5, calories_burned: 250, calories_consumed: 361, ex: ["Run", "Squats"], food: ["Rice", "Egg"] });
  });

  it("recalculates totals from stored rows, ignoring any client-side sum", async () => {
    const before = await day(userA, D);
    await db.as(userA, (q) =>
      q("update public.food_entries set estimated_calories = 999 where daily_log_id = $1 and position = 0", [before!.id])
    );
    await db.as(userA, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: null, foods: null }));
    expect((await day(userA, D))?.calories_consumed).toBe(999 + 156);
  });

  it("rejects dates more than one day past UTC today", async () => {
    const err = await pgError(() =>
      db.as(userA, (q) => save(q, { date: "2999-01-01", updateWeight: false, weight: null, exercises: [], foods: [] }))
    );
    expect(err?.message).toMatch(/future/);
  });
});

describe("save_daily_log — weight sync to profiles.current_weight_kg", () => {
  async function profileWeight(userId: string) {
    return Number((await db.admin<{ w: string }>("select current_weight_kg w from public.profiles where user_id = $1", [userId])).rows[0].w);
  }

  it("a newer weight updates the profile", async () => {
    await db.as(userA, (q) => save(q, { date: "2026-11-25", updateWeight: true, weight: 60.2, exercises: null, foods: null }));
    expect(await profileWeight(userA)).toBe(60.2);
  });

  it("an older weight does not overwrite the profile", async () => {
    await db.as(userA, (q) => save(q, { date: "2026-11-25", updateWeight: true, weight: 60.2, exercises: null, foods: null }));
    await db.as(userA, (q) => save(q, { date: "2026-11-01", updateWeight: true, weight: 65, exercises: null, foods: null }));
    expect(await profileWeight(userA)).toBe(60.2);
  });
});

describe("save_daily_log — isolation", () => {
  it("always writes the caller's own log; user B saving the same date does not touch A", async () => {
    await db.as(userB, (q) => save(q, { date: D, updateWeight: true, weight: 80, exercises: [], foods: [] }));
    expect(await day(userA, D)).toMatchObject({ weight: 61.5, ex: ["Run", "Squats"], food: ["Rice", "Egg"] });
    expect(await day(userB, D)).toMatchObject({ weight: 80, ex: [], food: [] });
  });

  it("anonymous callers cannot execute it", async () => {
    const err = await pgError(() =>
      db.as(null, (q) => save(q, { date: D, updateWeight: false, weight: null, exercises: [], foods: [] }))
    );
    expect(err?.message).toMatch(/permission denied|not authenticated/i);
  });

  it("is security invoker", async () => {
    const { rows } = await db.admin<{ prosecdef: boolean }>(
      "select prosecdef from pg_proc where proname = 'save_daily_log'"
    );
    expect(rows[0].prosecdef).toBe(false);
  });
});

describe("consume_ai_quota", () => {
  beforeEach(async () => {
    await db.admin("delete from public.ai_usage where user_id in ($1, $2)", [userA, userB]);
    await db.admin("update public.ai_limits set daily_limit = 3 where kind = 'plan'");
  });

  const consume = (userId: string | null, kind = "plan") =>
    db.as(userId, (q) => q<{ allowed: boolean; used: number; daily_limit: number }>("select * from public.consume_ai_quota($1)", [kind]));

  it("allows up to the limit, then refuses without incrementing", async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await consume(userA)).rows[0]);
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results.map((r) => r.used)).toEqual([1, 2, 3, 3, 3]);
    expect(results[0].daily_limit).toBe(3);
  });

  it("counts per user", async () => {
    for (let i = 0; i < 3; i++) await consume(userA);
    expect((await consume(userB)).rows[0]).toMatchObject({ allowed: true, used: 1 });
  });

  it("rejects unknown kinds and anonymous callers", async () => {
    expect((await pgError(() => consume(userA, "free_money")))?.message).toMatch(/unknown quota kind/);
    expect((await pgError(() => consume(null)))?.message).toMatch(/permission denied|not authenticated/i);
  });

  it("users cannot reset, lower or forge their counters or the limits", async () => {
    for (let i = 0; i < 3; i++) await consume(userA);
    const attempts = [
      "delete from public.ai_usage",
      "update public.ai_usage set count = 0",
      `insert into public.ai_usage (user_id, usage_date, kind, count) values (auth.uid(), current_date + 1, 'plan', 0)`,
      "update public.ai_limits set daily_limit = 10000",
      "delete from public.ai_limits",
    ];
    for (const sql of attempts) {
      const err = await pgError(() => db.as(userA, (q) => q(sql)));
      expect(err?.message, sql).toMatch(/permission denied|row-level security/i);
    }
    expect((await consume(userA)).rows[0].allowed).toBe(false);
  });

  it("users can read only their own usage", async () => {
    await consume(userA);
    await consume(userB);
    const rows = (await db.as(userA, (q) => q<{ user_id: string }>("select user_id from public.ai_usage"))).rows;
    expect(rows.map((r) => r.user_id)).toEqual([userA]);
  });
});

describe("cache tables are per-user", () => {
  it("insight_cache and nutrition_estimates are isolated", async () => {
    await db.as(userA, async (q) => {
      await q(`insert into public.insight_cache (user_id, input_hash, insights) values ($1, 'h', '["x"]')
               on conflict (user_id) do update set input_hash = excluded.input_hash`, [userA]);
      await q(`insert into public.nutrition_estimates (user_id, description_key, estimated_calories, protein_g, carbohydrates_g, fat_g, confidence)
               values ($1, '1|cup|rice', 205, 4, 44, 0.4, 'medium') on conflict do nothing`, [userA]);
    });
    await db.as(userB, async (q) => {
      for (const t of ["insight_cache", "nutrition_estimates"]) {
        expect((await q(`select 1 from public.${t}`)).rows, t).toHaveLength(0);
        expect((await q(`delete from public.${t} where user_id = $1 returning 1`, [userA])).rows, t).toHaveLength(0);
      }
    });
    for (const [t, sql] of [
      ["insight_cache", `insert into public.insight_cache (user_id, input_hash, insights) values ($1, 'h', '[]')`],
      ["nutrition_estimates", `insert into public.nutrition_estimates (user_id, description_key, estimated_calories, protein_g, carbohydrates_g, fat_g, confidence) values ($1, 'k', 1, 0, 0, 0, 'low')`],
    ]) {
      const err = await pgError(() => db.as(userB, (q) => q(sql, [userA])));
      expect(err?.message, t).toMatch(/row-level security/i);
    }
  });
});
