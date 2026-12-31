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

/** Adult BMI below this is underweight (WHO). Not valid for under-18s. */
export const HEALTHY_BMI_MIN = 18.5;

/** Unrounded, so the 18.5 boundary is exact. */
function rawBMI(weightKg: number, heightCm: number): number {
  return weightKg / (heightCm / 100) ** 2;
}

/** Lowest adult weight (kg, one decimal, rounded up) that is not underweight for this height. */
export function minHealthyWeightKg(heightCm: number): number {
  return Math.ceil(HEALTHY_BMI_MIN * (heightCm / 100) ** 2 * 10) / 10;
}

/** Informational category only — never presented as a diagnosis. */
export function bmiCategory(bmi: number): BMICategory {
  if (bmi < HEALTHY_BMI_MIN) return "Underweight";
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

/**
 * Bounds for any daily calorie target the app stores or shows. Shared with
 * the Zod schemas (lib/validations/schemas.ts) and the SQL check constraint
 * on fitness_plans.calorie_target (migration 20261204000200) — keep all three
 * in sync; tests assert the code and SQL values match.
 */
export const CALORIE_TARGET_MIN = 1200;
export const CALORIE_TARGET_MAX = 6000;

/** Users younger than this never get a goal-based deficit or surplus. */
export const ADULT_AGE = 18;

export function clampCalorieTarget(kcal: number): number {
  return Math.min(CALORIE_TARGET_MAX, Math.max(CALORIE_TARGET_MIN, Math.round(kcal)));
}

/**
 * Suggests a daily calorie target from TDEE + goal, clamped to
 * [CALORIE_TARGET_MIN, CALORIE_TARGET_MAX]. For users under 18 the goal never
 * adds a deficit or surplus: the target is maintenance (TDEE), still clamped.
 * The AI plan always receives — and is overwritten with — this value.
 */
export function estimateCalorieTarget(
  tdee: number,
  goal: FitnessGoal,
  age?: number
): number {
  if (age !== undefined && age < ADULT_AGE) return clampCalorieTarget(tdee);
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
  return clampCalorieTarget(target);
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

const SECONDS_PER_REP = 5;

function setsRepsMinutes(sets: number, reps: number): number {
  return Math.max(1, (sets * reps * SECONDS_PER_REP) / 60);
}

/** Minutes one logged exercise counts for: its duration, else derived from sets and reps. */
export function exerciseMinutes(ex: { durationMinutes?: number | null; sets?: number | null; reps?: number | null }): number {
  if (ex.durationMinutes && ex.durationMinutes > 0) return ex.durationMinutes;
  if (ex.sets && ex.reps) return setsRepsMinutes(ex.sets, ex.reps);
  return 0;
}

/** More exercise than a day's waking hours is a typo, not a workout. */
export const MAX_EXERCISE_MINUTES_PER_DAY = 16 * 60;

/**
 * Fallback when only sets/reps are given: about 5 seconds per rep, at least one
 * minute, then the MET formula. Rest between sets is not counted.
 */
export function estimateCaloriesFromSetsReps(
  sets: number,
  reps: number,
  intensity: Intensity,
  bodyWeightKg: number
): number {
  return calculateExerciseCalories(intensity, setsRepsMinutes(sets, reps), bodyWeightKg);
}

/**
 * Why the goal's deficit or surplus was not applied:
 * - minor: under 18, always maintenance
 * - underweight: adult BMI below 18.5, so never a deficit
 * - goal_reached: the current weight is already at or past the target
 */
export type TargetAdjustment = "minor" | "underweight" | "goal_reached";

function targetAdjustment(
  p: { age: number; heightCm: number; fitnessGoal: FitnessGoal; targetWeightKg?: number },
  weightKg: number
): TargetAdjustment | null {
  const { fitnessGoal: goal, targetWeightKg: target } = p;
  if (goal === "maintain_weight" || goal === "improve_fitness") return null;
  if (p.age < ADULT_AGE) return "minor";
  if (goal === "lose_weight") {
    if (rawBMI(weightKg, p.heightCm) < HEALTHY_BMI_MIN) return "underweight";
    if (target !== undefined && weightKg <= target) return "goal_reached";
  }
  if (goal === "gain_weight" && target !== undefined && weightKg >= target) return "goal_reached";
  return null;
}

export function isUnderweightAdult(age: number, heightCm: number, weightKg: number): boolean {
  return age >= ADULT_AGE && rawBMI(weightKg, heightCm) < HEALTHY_BMI_MIN;
}

/**
 * Full deterministic chain used everywhere a target is shown or stored:
 * BMR (Mifflin-St Jeor) → TDEE (activity) → goal-adjusted, clamped target.
 * With an `adjustment`, the target is maintenance and the UI says why.
 */
export function calorieTargetForProfile(
  profile: {
    age: number;
    gender: Gender;
    heightCm: number;
    activityLevel: ActivityLevel;
    fitnessGoal: FitnessGoal;
    targetWeightKg?: number;
  },
  weightKg: number
): { bmr: number; tdee: number; target: number; adjustment: TargetAdjustment | null } {
  const bmr = calculateBMR(weightKg, profile.heightCm, profile.age, profile.gender);
  const tdee = calculateTDEE(bmr, profile.activityLevel);
  const adjustment = targetAdjustment(profile, weightKg);
  const goal = adjustment ? "maintain_weight" : profile.fitnessGoal;
  return { bmr, tdee, target: estimateCalorieTarget(tdee, goal, profile.age), adjustment };
}
