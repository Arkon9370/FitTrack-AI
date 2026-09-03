// Deterministic, testable health math.
// IMPORTANT: none of this logic should ever be delegated to the LLM.
// The LLM interprets and personalizes; this module computes.

import type { ActivityLevel, FitnessGoal, Gender, Intensity } from "@/types";
import { ACTIVITY_MULTIPLIERS } from "@/types";

/** Body Mass Index, kg / m^2. */
export function calculateBMI(weightKg: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) {
    throw new Error("weightKg and heightCm must be positive");
  }
  const heightM = heightCm / 100;
  return Number((weightKg / (heightM * heightM)).toFixed(1));
}

export type BMICategory =
  | "Underweight"
  | "Healthy Weight"
  | "Overweight"
  | "Obesity";

/** Informational category only — never presented as a diagnosis. */
export function bmiCategory(bmi: number): BMICategory {
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Healthy Weight";
  if (bmi < 30) return "Overweight";
  return "Obesity";
}

/**
 * Basal Metabolic Rate using the Mifflin-St Jeor equation.
 * Men:   BMR = 10W + 6.25H - 5A + 5
 * Women: BMR = 10W + 6.25H - 5A - 161
 * "Other" uses the average of the male/female offsets as a neutral estimate.
 */
export function calculateBMR(
  weightKg: number,
  heightCm: number,
  age: number,
  gender: Gender
): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const offset = gender === "male" ? 5 : gender === "female" ? -161 : -78;
  return Math.round(base + offset);
}

/** Total Daily Energy Expenditure: BMR scaled by an activity multiplier. */
export function calculateTDEE(bmr: number, activityLevel: ActivityLevel): number {
  return Math.round(bmr * ACTIVITY_MULTIPLIERS[activityLevel]);
}

// Safety rails: never suggest a deficit/surplus beyond what is broadly
// considered safe for unsupervised, general audiences.
const MAX_SAFE_DEFICIT = 750; // kcal/day below TDEE
const MAX_SAFE_SURPLUS = 500; // kcal/day above TDEE
const ABSOLUTE_MIN_CALORIES = 1200; // never recommend going below this

/**
 * Suggests a daily calorie target from TDEE + goal, clamped to safe bounds.
 * This value is a starting point; the AI plan may reference it but must not
 * override these safety bounds.
 */
export function estimateCalorieTarget(
  tdee: number,
  goal: FitnessGoal
): number {
  let target = tdee;
  switch (goal) {
    case "lose_weight":
      target = tdee - Math.min(500, MAX_SAFE_DEFICIT);
      break;
    case "gain_weight":
    case "build_muscle":
      target = tdee + Math.min(350, MAX_SAFE_SURPLUS);
      break;
    case "maintain_weight":
    case "improve_fitness":
    default:
      target = tdee;
  }
  return Math.max(ABSOLUTE_MIN_CALORIES, Math.round(target));
}

// MET (Metabolic Equivalent of Task) values by broad exercise category and
// intensity. This is a simplified lookup — real MET tables have hundreds of
// entries; this keeps the portfolio scope reasonable while staying honest
// about being an approximation.
const MET_TABLE: Record<Intensity, number> = {
  light: 3.0,
  moderate: 5.5,
  vigorous: 8.0,
};

/**
 * Calories burned via the standard MET formula:
 *   kcal/min = MET * 3.5 * bodyWeightKg / 200
 *   kcal     = kcal/min * durationMinutes
 */
export function calculateExerciseCalories(
  intensity: Intensity,
  durationMinutes: number,
  bodyWeightKg: number
): number {
  if (durationMinutes <= 0 || bodyWeightKg <= 0) return 0;
  const met = MET_TABLE[intensity];
  const caloriesPerMinute = (met * 3.5 * bodyWeightKg) / 200;
  return Math.round(caloriesPerMinute * durationMinutes);
}

/**
 * Fallback estimate when only sets/reps are provided (no duration).
 * Assumes ~35 seconds of work per rep (lift + reset) to derive an
 * approximate duration, then reuses the MET formula. Always low confidence.
 */
export function estimateCaloriesFromSetsReps(
  sets: number,
  reps: number,
  intensity: Intensity,
  bodyWeightKg: number
): number {
  const estimatedSeconds = sets * reps * 5; // ~5s per rep, conservative
  const estimatedMinutes = Math.max(1, estimatedSeconds / 60);
  return calculateExerciseCalories(intensity, estimatedMinutes, bodyWeightKg);
}
