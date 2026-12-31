import "server-only";
import { createHash } from "node:crypto";
import { ADULT_AGE, calorieTargetForProfile } from "@/lib/calculations/calories";
import { FITNESS_GOAL_LABELS, type FitnessPlan, type Profile } from "@/types";

/** Smaller target changes (normal day-to-day weight changes) do not make a plan outdated. */
export const OUTDATED_CALORIE_DIFFERENCE = 100;

const normalize = (s: string | null) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Hash of the profile fields that shape a plan. Stored with it as profile_key. */
export function planProfileKey(p: Profile): string {
  const parts = [
    p.fitnessGoal,
    p.activityLevel,
    p.targetWeightKg,
    p.heightCm,
    p.gender,
    p.age >= ADULT_AGE,
    p.dietaryPreference,
    normalize(p.allergies),
    normalize(p.injuries),
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/** True when the plan no longer matches the profile it is shown next to. */
export function isPlanOutdated(plan: Pick<FitnessPlan, "profileKey" | "goal" | "calorieTarget">, profile: Profile): boolean {
  const { target } = calorieTargetForProfile(profile, profile.currentWeightKg);
  if (Math.abs(plan.calorieTarget - target) >= OUTDATED_CALORIE_DIFFERENCE) return true;
  // Plans saved before profile_key existed can only be compared by goal.
  if (!plan.profileKey) return plan.goal !== FITNESS_GOAL_LABELS[profile.fitnessGoal];
  return plan.profileKey !== planProfileKey(profile);
}
