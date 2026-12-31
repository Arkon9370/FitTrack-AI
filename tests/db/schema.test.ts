import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CALORIE_TARGET_MAX, CALORIE_TARGET_MIN } from "@/lib/calculations/calories";
import { MAX_ITEM } from "@/lib/calculations/foodLimits";
import { DietaryPreferenceSchema } from "@/lib/validations/schemas";
import { openTestDb, type TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await openTestDb();
}, 120_000);
afterAll(() => db?.close());

describe("schema constants shared with code", () => {
  it("fitness_plans.calorie_target check matches CALORIE_TARGET_MIN/MAX", async () => {
    const { rows } = await db.admin<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
       where conname = 'fitness_plans_calorie_target_check'`
    );
    expect(rows[0].def).toContain(`>= ${CALORIE_TARGET_MIN}`);
    expect(rows[0].def).toContain(`<= ${CALORIE_TARGET_MAX}`);
  });

  it("profiles.dietary_preference check lists the same values as the form", async () => {
    const { rows } = await db.admin<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'profiles_dietary_preference_check'"
    );
    const values = [...rows[0].def.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(values.sort()).toEqual([...DietaryPreferenceSchema.options].sort());
  });

  it("per-item food limits match nutrition_estimates and food_entries", async () => {
    const { rows } = await db.admin<{ def: string; rel: string }>(
      `select pg_get_constraintdef(oid) as def, conrelid::regclass::text as rel from pg_constraint
       where contype = 'c' and conrelid in ('public.nutrition_estimates'::regclass, 'public.food_entries'::regclass)`
    );
    const maxOf = (table: string, column: string) => {
      const def = rows.filter((r) => r.rel.endsWith(table)).map((r) => r.def).find((d) => d.includes(column) && /<=/.test(d));
      return def ? Number(new RegExp(`${column} <= \\(?'?([0-9]+)`).exec(def)?.[1]) : null;
    };
    for (const [column, max] of [["estimated_calories", MAX_ITEM.calories], ["protein_g", MAX_ITEM.proteinG], ["carbohydrates_g", MAX_ITEM.carbohydratesG], ["fat_g", MAX_ITEM.fatG]] as const) {
      for (const table of ["nutrition_estimates", "food_entries"]) {
        const dbMax = maxOf(table, column);
        // Where the database has an upper bound, ours must not exceed it.
        if (dbMax !== null) expect(max, `${table}.${column}`).toBeLessThanOrEqual(dbMax);
      }
    }
    expect(maxOf("nutrition_estimates", "estimated_calories")).toBe(MAX_ITEM.calories);
  });
});
