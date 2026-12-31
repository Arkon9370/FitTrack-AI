import type { DescribedFood, NutritionAnalysis, WeeklyPlan } from "@/types";
import {
  InsightsResponseSchema,
  MealDescriptionSchema,
  NutritionAnalysisSchema,
  WeeklyPlanSchema,
} from "@/lib/validations/schemas";
import { WEEKDAYS } from "@/lib/dates";
import { AIProviderError } from "./provider";

/**
 * Pure validators for raw model output. Anything that does not match the
 * contract is rejected as `invalid_response` — never partially accepted.
 */

export function parseNutritionResponse(raw: unknown, expectedCount: number): NutritionAnalysis {
  const parsed = NutritionAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AIProviderError("invalid_response", `nutrition schema: ${parsed.error.issues[0]?.message}`);
  }
  const foods = parsed.data.foods;
  if (foods.length !== expectedCount) {
    throw new AIProviderError(
      "invalid_response",
      `nutrition count mismatch: expected ${expectedCount}, got ${foods.length}`
    );
  }
  foods.forEach((f, i) => {
    if (f.index !== i + 1) {
      throw new AIProviderError("invalid_response", `nutrition order mismatch at position ${i + 1}: index ${f.index}`);
    }
  });
  return { foods };
}

export function parseMealDescription(raw: unknown): DescribedFood[] {
  const parsed = MealDescriptionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AIProviderError("invalid_response", `meal schema: ${parsed.error.issues[0]?.message}`);
  }
  return parsed.data.foods.map((f) => ({ ...f, quantity: Math.round(f.quantity * 100) / 100 }));
}

export function parsePlanResponse(raw: unknown): WeeklyPlan {
  const parsed = WeeklyPlanSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AIProviderError("invalid_response", `plan schema: ${parsed.error.issues[0]?.message}`);
  }
  const plan = parsed.data;
  const days = plan.days.map((d, i) => {
    const expected = WEEKDAYS[i];
    if (!d.day.trim().toLowerCase().startsWith(expected.toLowerCase())) {
      throw new AIProviderError("invalid_response", `plan day ${i + 1} is "${d.day}", expected ${expected}`);
    }
    return { ...d, day: expected };
  });
  return { ...plan, days };
}

/** The calorie target is computed in code; whatever the model said is replaced. */
export function withComputedCalorieTarget(plan: WeeklyPlan, calorieTarget: number): WeeklyPlan {
  return { ...plan, dailyCalorieTarget: calorieTarget };
}

export function parseInsightsResponse(raw: unknown): string[] {
  const parsed = InsightsResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AIProviderError("invalid_response", `insights schema: ${parsed.error.issues[0]?.message}`);
  }
  return parsed.data.insights.map((s) => s.trim()).filter(Boolean).slice(0, 5);
}
