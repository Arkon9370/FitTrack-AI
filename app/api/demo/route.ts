import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { fetchProfile } from "@/lib/supabase/queries";
import { isDemoEnabled } from "@/lib/env";
import { DEFAULT_TIME_ZONE, getWeekBounds, isValidTimeZone, todayInTimeZone } from "@/lib/dates";
import { calorieTargetForProfile } from "@/lib/calculations/calories";
import { exerciseCalories } from "@/lib/calculations/nutrition";
import { DEMO_PROFILE, demoDays, demoPlan } from "@/lib/demo/sampleData";
import { planProfileKey } from "@/lib/server/plan";
import { FITNESS_GOAL_LABELS } from "@/types";
import type { Json } from "@/types/database";

/**
 * POST /api/demo — fills a new anonymous account with sample data. Everything
 * is written as that user under RLS. Real accounts are refused, and an
 * account that already has logged days is left as it is.
 */
export async function POST(request: Request) {
  if (!isDemoEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_anonymous) return NextResponse.json({ error: "Only demo accounts can be filled with sample data." }, { status: 403 });

  const body = await request.json().catch(() => null);
  const timezone = isValidTimeZone(body?.timezone) ? body.timezone : DEFAULT_TIME_ZONE;
  const supabase = await createClient();
  const fail = (what: string, err: unknown) => {
    console.error(`[demo] ${what}`, err);
    return NextResponse.json({ error: "The demo could not be prepared. Please try again." }, { status: 500 });
  };

  try {
    const { count, error: countError } = await supabase
      .from("daily_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if (countError) return fail("count", countError);
    if ((count ?? 0) > 0) return NextResponse.json({ ready: true });

    if (!(await fetchProfile(supabase, user.id))) {
      const { error } = await supabase.from("profiles").insert({
        user_id: user.id,
        age: DEMO_PROFILE.age,
        gender: DEMO_PROFILE.gender,
        height_cm: DEMO_PROFILE.heightCm,
        current_weight_kg: DEMO_PROFILE.currentWeightKg,
        target_weight_kg: DEMO_PROFILE.targetWeightKg,
        activity_level: DEMO_PROFILE.activityLevel,
        fitness_goal: DEMO_PROFILE.fitnessGoal,
        display_name: DEMO_PROFILE.displayName,
        dietary_preference: DEMO_PROFILE.dietaryPreference,
        allergies: DEMO_PROFILE.allergies,
        timezone,
      });
      if (error) return fail("profile", error);
    }

    // Newest day first and the count check above looks at any day, so a run
    // that stops half way still leaves a usable account.
    const today = todayInTimeZone(timezone);
    for (const day of demoDays(today).reverse()) {
      const { error } = await supabase.rpc("save_daily_log", {
        p_log_date: day.date,
        p_update_weight: day.weightKg !== null,
        p_weight_kg: day.weightKg,
        p_exercises: day.exercises.map((e) => ({
          exercise_name: e.exerciseName,
          sets: e.sets,
          reps: e.reps,
          duration_minutes: e.durationMinutes,
          intensity: e.intensity,
          estimated_calories: exerciseCalories(e, day.weightKg ?? DEMO_PROFILE.currentWeightKg),
        })),
        p_foods: day.foods.map((f) => ({
          food_name: f.foodName,
          quantity: f.quantity,
          unit: f.unit,
          estimated_calories: f.estimatedCalories,
          protein_g: f.proteinG,
          carbohydrates_g: f.carbohydratesG,
          fat_g: f.fatG,
          confidence: f.confidence,
        })),
      });
      if (error) return fail(`day ${day.date}`, error);
    }

    const profile = await fetchProfile(supabase, user.id);
    if (!profile) return fail("profile", "missing after insert");
    const { target } = calorieTargetForProfile(profile, profile.currentWeightKg);
    const { weekStart, weekEnd } = getWeekBounds(today);
    const { error: planError } = await supabase.from("fitness_plans").upsert(
      {
        user_id: user.id,
        week_start: weekStart,
        week_end: weekEnd,
        goal: FITNESS_GOAL_LABELS[profile.fitnessGoal],
        calorie_target: target,
        plan_json: demoPlan(target) as unknown as Json,
        profile_key: planProfileKey(profile),
      },
      { onConflict: "user_id,week_start" }
    );
    // The account works without the sample plan.
    if (planError) console.error("[demo] plan", planError);
  } catch (err) {
    return fail("seed", err);
  }
  return NextResponse.json({ ready: true });
}
