import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { fetchProfile } from "@/lib/supabase/queries";
import type { Json } from "@/types/database";
import { mapFitnessPlan } from "@/lib/mappers";
import { calorieTargetForProfile, isUnderweightAdult } from "@/lib/calculations/calories";
import { addDays, getWeekBounds, todayInTimeZone } from "@/lib/dates";
import { getAIProvider, AIProviderError, aiErrorStatus } from "@/lib/ai";
import { withComputedCalorieTarget } from "@/lib/ai/parse";
import { consumeAIQuota, quotaExceededMessage, refundAIQuota } from "@/lib/server/quota";
import { isPlanOutdated, planProfileKey } from "@/lib/server/plan";
import { applyDietaryNeeds } from "@/lib/dietaryNeeds";
import { ACTIVITY_LEVEL_LABELS, DIETARY_PREFERENCE_LABELS, FITNESS_GOAL_LABELS } from "@/types";

/**
 * Plan generation is the slowest call (large structured output). Gemini is
 * capped at 25 s per attempt with one retry, so 60 s covers the worst case
 * and stays far below Vercel Hobby's 300 s limit.
 */
export const maxDuration = 60;

/**
 * GET /api/fitness-plan — list the user's saved plans, most recent week first.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fitness_plans")
    .select("*")
    .eq("user_id", user.id)
    .order("week_start", { ascending: false });

  if (error) {
    console.error("[fitness-plan] GET", error);
    return NextResponse.json({ error: "Failed to load plans." }, { status: 500 });
  }

  return NextResponse.json({ plans: (data || []).map(mapFitnessPlan) });
}

/**
 * POST /api/fitness-plan — generate (or return the saved) plan for the
 * user's current week (Monday–Sunday in their time zone).
 *
 * Without `force`, the week's plan is returned if it still matches the
 * profile; an outdated one is replaced. Every generation consumes one unit of
 * the daily "plan" quota, given back if no plan could be saved.
 * The stored calorie target is always the deterministic one.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const force = body?.force === true;

  const supabase = await createClient();
  let profile;
  try {
    profile = await fetchProfile(supabase, user.id);
  } catch (err) {
    console.error("[fitness-plan] profile", err);
    return NextResponse.json({ error: "Failed to load your profile." }, { status: 500 });
  }
  if (!profile) {
    return NextResponse.json({ error: "Complete your profile before generating a plan." }, { status: 400 });
  }

  const today = todayInTimeZone(profile.timezone);
  const { weekStart, weekEnd } = getWeekBounds(today);

  if (!force) {
    const { data: existing, error } = await supabase
      .from("fitness_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .maybeSingle();
    if (error) {
      console.error("[fitness-plan] existing", error);
      return NextResponse.json({ error: "Failed to load your plans." }, { status: 500 });
    }
    if (existing) {
      const plan = mapFitnessPlan(existing);
      if (!isPlanOutdated(plan, profile)) return NextResponse.json({ plan, cached: true });
    }
  }

  const { target: calorieTarget } = calorieTargetForProfile(profile, profile.currentWeightKg);

  // ~14 days of history (user's time zone) for context.
  const { data: logs, error: logsError } = await supabase
    .from("daily_logs")
    .select("id, log_date, weight_kg")
    .eq("user_id", user.id)
    .gte("log_date", addDays(today, -13))
    .lte("log_date", today)
    .order("log_date", { ascending: false });
  if (logsError) {
    console.error("[fitness-plan] logs", logsError);
    return NextResponse.json({ error: "Failed to load your history." }, { status: 500 });
  }

  const logIds = (logs || []).map((l) => l.id);
  const logDateById = new Map((logs || []).map((l) => [l.id, l.log_date]));
  const recentWeights = (logs || [])
    .filter((l) => l.weight_kg !== null)
    .map((l) => ({ date: l.log_date, weightKg: Number(l.weight_kg) }));

  let recentWorkouts: { date: string; exerciseName: string; intensity: string }[] = [];
  let recentFoods: { date: string; foodName: string; calories: number }[] = [];
  if (logIds.length > 0) {
    const [ex, food] = await Promise.all([
      supabase.from("exercises").select("daily_log_id, exercise_name, intensity").in("daily_log_id", logIds),
      supabase.from("food_entries").select("daily_log_id, food_name, estimated_calories").in("daily_log_id", logIds),
    ]);
    if (ex.error || food.error) {
      console.error("[fitness-plan] history", ex.error ?? food.error);
      return NextResponse.json({ error: "Failed to load your history." }, { status: 500 });
    }
    const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
    recentWorkouts = (ex.data || [])
      .map((e) => ({
        date: logDateById.get(e.daily_log_id) || "",
        exerciseName: e.exercise_name,
        intensity: e.intensity,
      }))
      .sort(newestFirst)
      .slice(0, 50);
    recentFoods = (food.data || [])
      .map((f) => ({
        date: logDateById.get(f.daily_log_id) || "",
        foodName: f.food_name,
        calories: f.estimated_calories,
      }))
      .sort(newestFirst)
      .slice(0, 80);
  }

  try {
    const quota = await consumeAIQuota(supabase, "plan");
    if (!quota.allowed) {
      return NextResponse.json({ error: quotaExceededMessage("plan", quota.limit) }, { status: 429 });
    }
  } catch (err) {
    console.error("[fitness-plan] quota", err);
    return NextResponse.json({ error: "Failed to generate a plan right now." }, { status: 500 });
  }

  let plan;
  try {
    plan = await getAIProvider().generateFitnessPlan({
      age: profile.age,
      gender: profile.gender,
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: ACTIVITY_LEVEL_LABELS[profile.activityLevel],
      fitnessGoal: FITNESS_GOAL_LABELS[profile.fitnessGoal],
      calorieTarget,
      underweight: isUnderweightAdult(profile.age, profile.heightCm, profile.currentWeightKg),
      dietaryPreference: DIETARY_PREFERENCE_LABELS[profile.dietaryPreference],
      allergies: profile.allergies,
      injuries: profile.injuries,
      recentWeights,
      recentWorkouts,
      recentFoods,
    });
  } catch (err) {
    await refundAIQuota(supabase, "plan");
    if (err instanceof AIProviderError) {
      console.error(`[fitness-plan] AI ${err.kind}: ${err.detail ?? ""}`);
      return NextResponse.json({ error: err.message }, { status: aiErrorStatus(err) });
    }
    console.error("[fitness-plan] generation error", err);
    return NextResponse.json({ error: "Failed to generate a plan right now." }, { status: 500 });
  }

  const { plan: safePlan, removed } = applyDietaryNeeds(plan, profile);
  if (removed.length > 0) console.warn(`[fitness-plan] removed ${removed.length} meal item(s) that conflict with the diet or allergies`);
  const finalPlan = withComputedCalorieTarget(safePlan, calorieTarget);
  const { data: savedPlan, error: saveError } = await supabase
    .from("fitness_plans")
    .upsert(
      {
        user_id: user.id,
        week_start: weekStart,
        week_end: weekEnd,
        goal: FITNESS_GOAL_LABELS[profile.fitnessGoal],
        calorie_target: calorieTarget,
        plan_json: finalPlan as unknown as Json,
        profile_key: planProfileKey(profile),
      },
      { onConflict: "user_id,week_start" }
    )
    .select("*")
    .single();

  if (saveError || !savedPlan) {
    await refundAIQuota(supabase, "plan");
    console.error("[fitness-plan] save", saveError);
    return NextResponse.json({ error: "Plan was generated but could not be saved." }, { status: 500 });
  }

  return NextResponse.json({ plan: mapFitnessPlan(savedPlan), cached: false });
}
