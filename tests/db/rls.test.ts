import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDb, pgError, type TestDb } from "./harness";

let db: TestDb;
let userA: string;
let userB: string;
let logA: string;
let planA: string;

const profileValues = (userId: string) => [userId, 30, "female", 165, 62, 58, "moderately_active", "lose_weight"];
const PROFILE_INSERT = `insert into public.profiles
  (user_id, age, gender, height_cm, current_weight_kg, target_weight_kg, activity_level, fitness_goal)
  values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`;

beforeAll(async () => {
  db = await openTestDb();
  userA = await db.createUser();
  userB = await db.createUser();

  await db.as(userA, async (q) => {
    await q(PROFILE_INSERT, profileValues(userA));
    logA = (await q<{ id: string }>(
      `insert into public.daily_logs (user_id, log_date, weight_kg) values ($1, '2026-11-30', 62) returning id`,
      [userA]
    )).rows[0].id;
    await q(
      `insert into public.exercises (daily_log_id, exercise_name, intensity, estimated_calories) values ($1, 'Run', 'moderate', 200)`,
      [logA]
    );
    await q(
      `insert into public.food_entries (daily_log_id, food_name, quantity, unit, estimated_calories) values ($1, 'Rice', 1, 'cup', 200)`,
      [logA]
    );
    planA = (await q<{ id: string }>(
      `insert into public.fitness_plans (user_id, week_start, week_end, goal, calorie_target, plan_json)
       values ($1, '2026-11-30', '2026-12-06', 'Lose Weight', 1800, '{}'::jsonb) returning id`,
      [userA]
    )).rows[0].id;
  });
  await db.as(userB, (q) => q(PROFILE_INSERT, profileValues(userB)));
}, 60_000);

afterAll(async () => {
  if (!db) return;
  await db.admin("delete from auth.users where id in ($1, $2)", [userA, userB]);
  await db.close();
});

describe("migrations", () => {
  it("apply from empty and create every table with RLS enabled", async () => {
    const { rows } = await db.admin<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' order by c.relname`
    );
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) expect(row.relrowsecurity, row.relname).toBe(true);
  });
});

describe("fitness_plans upsert (regenerate) — regression for missing UPDATE policy", () => {
  it("lets the owner upsert over an existing week", async () => {
    const err = await pgError(() =>
      db.as(userA, (q) =>
        q(
          `insert into public.fitness_plans (user_id, week_start, week_end, goal, calorie_target, plan_json)
           values ($1, '2026-11-30', '2026-12-06', 'Lose Weight', 1750, '{"v":2}'::jsonb)
           on conflict (user_id, week_start) do update
             set calorie_target = excluded.calorie_target, plan_json = excluded.plan_json`,
          [userA]
        )
      )
    );
    expect(err).toBeNull();
    const { rows } = await db.admin<{ calorie_target: number }>(
      "select calorie_target from public.fitness_plans where id = $1",
      [planA]
    );
    expect(rows[0].calorie_target).toBe(1750);
  });

  it("does not let user B move a plan to themselves or edit A's plan", async () => {
    const { rows } = await db.as(userB, (q) =>
      q("update public.fitness_plans set goal = 'hacked' where id = $1 returning id", [planA])
    );
    expect(rows).toHaveLength(0);
    const err = await pgError(() =>
      db.as(userA, (q) => q("update public.fitness_plans set user_id = $1 where id = $2", [userB, planA]))
    );
    expect(err?.message).toMatch(/row-level security/i);
  });
});

describe("child-row UPDATE with check — regression", () => {
  it("rejects re-parenting an exercise/food into another user's log", async () => {
    const logB = await db.as(userB, async (q) =>
      (await q<{ id: string }>(
        `insert into public.daily_logs (user_id, log_date) values ($1, '2026-11-29') returning id`,
        [userB]
      )).rows[0].id
    );
    for (const table of ["exercises", "food_entries"]) {
      const err = await pgError(() =>
        db.as(userA, (q) => q(`update public.${table} set daily_log_id = $1 where daily_log_id = $2`, [logB, logA]))
      );
      expect(err?.message, table).toMatch(/row-level security/i);
    }
  });
});

describe("cross-user isolation", () => {
  const ownedTables: { table: string; where: string; id: () => string }[] = [
    { table: "profiles", where: "user_id = $1", id: () => userA },
    { table: "daily_logs", where: "id = $1", id: () => logA },
    { table: "exercises", where: "daily_log_id = $1", id: () => logA },
    { table: "food_entries", where: "daily_log_id = $1", id: () => logA },
    { table: "fitness_plans", where: "id = $1", id: () => planA },
  ];

  for (const t of ownedTables) {
    it(`user B cannot select, update or delete user A's ${t.table}`, async () => {
      await db.as(userB, async (q) => {
        expect((await q(`select 1 from public.${t.table} where ${t.where}`, [t.id()])).rows).toHaveLength(0);
        const col = t.table === "fitness_plans" ? "goal" : t.table === "profiles" ? "gender" : t.table === "daily_logs" ? "weight_kg" : t.table === "exercises" ? "exercise_name" : "food_name";
        const value = col === "weight_kg" ? null : col === "gender" ? "other" : "x";
        expect((await q(`update public.${t.table} set ${col} = $2 where ${t.where} returning 1`, [t.id(), value])).rows).toHaveLength(0);
        expect((await q(`delete from public.${t.table} where ${t.where} returning 1`, [t.id()])).rows).toHaveLength(0);
      });
      const { rows } = await db.admin(`select 1 from public.${t.table} where ${t.where}`, [t.id()]);
      expect(rows.length).toBeGreaterThan(0);
    });
  }

  it("user B cannot insert rows owned by user A", async () => {
    const attempts = [
      ["daily_logs", `insert into public.daily_logs (user_id, log_date) values ($1, '2026-11-01')`, [userA]],
      ["fitness_plans", `insert into public.fitness_plans (user_id, week_start, week_end, goal, calorie_target, plan_json) values ($1, '2026-11-02', '2026-11-08', 'x', 2000, '{}')`, [userA]],
      ["exercises", `insert into public.exercises (daily_log_id, exercise_name, intensity) values ($1, 'x', 'light')`, [logA]],
      ["food_entries", `insert into public.food_entries (daily_log_id, food_name, quantity, unit) values ($1, 'x', 1, 'cup')`, [logA]],
    ] as const;
    for (const [name, sql, params] of attempts) {
      const err = await pgError(() => db.as(userB, (q) => q(sql, [...params])));
      expect(err?.message, name).toMatch(/row-level security/i);
    }
  });

  it("anonymous requests see nothing", async () => {
    await db.as(null, async (q) => {
      for (const t of ownedTables) {
        expect((await q(`select 1 from public.${t.table}`)).rows, t.table).toHaveLength(0);
      }
    });
  });
});
