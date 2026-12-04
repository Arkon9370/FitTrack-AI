-- Migration 2: one shared calorie-target range.
-- Must match CALORIE_TARGET_MIN / CALORIE_TARGET_MAX in
-- lib/calculations/calories.ts (asserted by tests/db/schema.test.ts).
-- The app has always clamped to >= 1200, so existing rows satisfy this.
alter table public.fitness_plans
  drop constraint if exists fitness_plans_calorie_target_check;
alter table public.fitness_plans
  add constraint fitness_plans_calorie_target_check
  check (calorie_target between 1200 and 6000);
