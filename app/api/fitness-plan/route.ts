import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { mapFitnessPlan, mapProfile } from "@/lib/mappers";
import { calorieTargetForProfile } from "@/lib/calculations/calories";
import { addDays, getWeekBounds, todayInTimeZone } from "@/lib/dates";
import { aiProvider, AIProviderError } from "@/lib/ai";
import { ACTIVITY_LEVEL_LABELS, FITNESS_GOAL_LABELS } from "@/types";

/**
 * GET /api/fitness-plan — list the user's saved plans, most recent first.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fitness_plans")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("fitness-plan GET error", error);
    return NextResponse.json({ error: "Failed to load plans." }, { status: 500 });
  }

  return NextResponse.json({ plans: (data || []).map(mapFitnessPlan) });
}

/**
 * POST /api/fitness-plan — generate (or return the cached) plan for the
 * current week.
 *
 * Free-tier protection: a plan is generated at most once per calendar week
 * per user unless `force` is explicitly passed — this is the simple,
 * PostgreSQL-backed rate limiting strategy described in the project brief.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const force = body?.force === true;

  const supabase = await createClient();

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("fitness-plan profile error", profileError);
    return NextResponse.json({ error: "Failed to load your profile." }, { status: 500 });
  }
  if (!profileRow) {
    return NextResponse.json(
      { error: "Complete your profile before generating a plan." },
      { status: 400 }
    );
  }
  const profile = mapProfile(profileRow);
  const today = todayInTimeZone(profile.timezone);
  const { weekStart, weekEnd } = getWeekBounds(today);

  if (!force) {
    const { data: existing } = await supabase
      .from("fitness_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq("week_start", weekStart)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ plan: mapFitnessPlan(existing), cached: true });
    }
  }

  const { target: calorieTarget } = calorieTargetForProfile(profile, profile.currentWeightKg);

  // Pull ~14 days of history for context.
  const since = addDays(today, -13);
  const { data: logs } = await supabase
    .from("daily_logs")
    .select("id, log_date, weight_kg")
    .eq("user_id", user.id)
    .gte("log_date", since)
    .order("log_date", { ascending: false });

  const logIds = (logs || []).map((l) => l.id);
  const recentWeights = (logs || [])
    .filter((l) => l.weight_kg !== null)
    .map((l) => ({ date: l.log_date, weightKg: Number(l.weight_kg) }));

  let recentWorkouts: { date: string; exerciseName: string; intensity: string }[] = [];
  let recentFoods: { date: string; foodName: string; calories: number }[] = [];

  if (logIds.length > 0) {
    const logDateById = new Map((logs || []).map((l) => [l.id, l.log_date]));

    const { data: exerciseRows } = await supabase
      .from("exercises")
      .select("daily_log_id, exercise_name, intensity")
      .in("daily_log_id", logIds)
      .limit(50);
    recentWorkouts = (exerciseRows || []).map((e) => ({
      date: logDateById.get(e.daily_log_id) || "",
      exerciseName: e.exercise_name,
      intensity: e.intensity,
    }));

    const { data: foodRows } = await supabase
      .from("food_entries")
      .select("daily_log_id, food_name, estimated_calories")
      .in("daily_log_id", logIds)
      .limit(80);
    recentFoods = (foodRows || []).map((f) => ({
      date: logDateById.get(f.daily_log_id) || "",
      foodName: f.food_name,
      calories: f.estimated_calories,
    }));
  }

  let plan;
  try {
    plan = await aiProvider.generateFitnessPlan({
      age: profile.age,
      gender: profile.gender,
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: ACTIVITY_LEVEL_LABELS[profile.activityLevel],
      fitnessGoal: FITNESS_GOAL_LABELS[profile.fitnessGoal],
      calorieTarget,
      recentWeights,
      recentWorkouts,
      recentFoods,
    });
  } catch (err) {
    if (err instanceof AIProviderError) {
      const status = err.kind === "rate_limited" ? 429 : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("fitness plan generation error", err);
    return NextResponse.json({ error: "Failed to generate a plan right now." }, { status: 500 });
  }

  const { data: savedPlan, error: saveError } = await supabase
    .from("fitness_plans")
    .upsert(
      {
        user_id: user.id,
        week_start: weekStart,
        week_end: weekEnd,
        goal: FITNESS_GOAL_LABELS[profile.fitnessGoal],
        calorie_target: calorieTarget,
        plan_json: plan as unknown as Database["public"]["Tables"]["fitness_plans"]["Insert"]["plan_json"],
      },
      { onConflict: "user_id,week_start" }
    )
    .select("*")
    .single();

  if (saveError || !savedPlan) {
    console.error("fitness plan save error", saveError);
    return NextResponse.json({ error: "Plan was generated but could not be saved." }, { status: 500 });
  }

  return NextResponse.json({ plan: mapFitnessPlan(savedPlan), cached: false });
}
