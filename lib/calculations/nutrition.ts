// Deterministic nutrition bookkeeping. The AI only estimates single items;
// every total is summed here from those per-item values.

import type { Confidence, Intensity } from "@/types";
import { calculateExerciseCalories, estimateCaloriesFromSetsReps } from "./calories";

export interface FoodNutrition {
  estimatedCalories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  confidence: Confidence;
}

export interface NutritionTotals {
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Normalizes stored/AI values: whole kcal, one-decimal macros. */
export function normalizeNutrition(n: FoodNutrition): FoodNutrition {
  return {
    estimatedCalories: Math.round(n.estimatedCalories),
    proteinG: round1(n.proteinG),
    carbohydratesG: round1(n.carbohydratesG),
    fatG: round1(n.fatG),
    confidence: n.confidence,
  };
}

export function sumNutrition(items: Pick<FoodNutrition, "estimatedCalories" | "proteinG" | "carbohydratesG" | "fatG">[]): NutritionTotals {
  const t = items.reduce(
    (acc, f) => ({
      calories: acc.calories + Math.round(f.estimatedCalories),
      proteinG: acc.proteinG + f.proteinG,
      carbohydratesG: acc.carbohydratesG + f.carbohydratesG,
      fatG: acc.fatG + f.fatG,
    }),
    { calories: 0, proteinG: 0, carbohydratesG: 0, fatG: 0 }
  );
  return { calories: t.calories, proteinG: round1(t.proteinG), carbohydratesG: round1(t.carbohydratesG), fatG: round1(t.fatG) };
}

/**
 * Identity of a food line for "is this new or changed?" decisions and the
 * preview cache: quantity + unit + name, case/whitespace-insensitive.
 */
export function foodKey(f: { foodName: string; quantity: number; unit: string }): string {
  const name = f.foodName.trim().replace(/\s+/g, " ").toLowerCase();
  const unit = f.unit.trim().toLowerCase();
  const qty = Number(f.quantity.toFixed(2));
  return `${qty}|${unit}|${name}`.slice(0, 200);
}

/**
 * Key for the server-side preview cache: a SHA-256 of foodKey, so arbitrary
 * food text (quotes, commas, parentheses) never reaches a PostgREST filter.
 */
export async function nutritionCacheKey(f: { foodName: string; quantity: number; unit: string }): Promise<string> {
  const bytes = new TextEncoder().encode(foodKey(f));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** MET-based calories for one logged exercise (0 when neither duration nor sets×reps is given). */
export function exerciseCalories(
  ex: { intensity: Intensity; durationMinutes?: number | null; sets?: number | null; reps?: number | null },
  bodyWeightKg: number
): number {
  if (ex.durationMinutes && ex.durationMinutes > 0) {
    return calculateExerciseCalories(ex.intensity, ex.durationMinutes, bodyWeightKg);
  }
  if (ex.sets && ex.reps) {
    return estimateCaloriesFromSetsReps(ex.sets, ex.reps, ex.intensity, bodyWeightKg);
  }
  return 0;
}
