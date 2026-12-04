import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CALORIE_TARGET_MAX, CALORIE_TARGET_MIN } from "@/lib/calculations/calories";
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
});
