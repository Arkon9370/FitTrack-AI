import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { fetchProfile } from "@/lib/supabase/queries";
import { ProgressInputSchema } from "@/lib/validations/schemas";
import { mapDailyLog } from "@/lib/mappers";
import { addDays, isFutureDate, isISODate, todayInTimeZone } from "@/lib/dates";
import { exerciseCalories } from "@/lib/calculations/nutrition";
import { resolveFoodNutrition, type RejectedFood } from "@/lib/server/nutrition";
import { loadDay } from "@/lib/server/day";
import type { Json } from "@/types/database";

// One AI call (two attempts at most) plus a few queries.
export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });
const serverError = (what: string, err: unknown) => {
  console.error(`[progress] ${what}`, err);
  return json({ error: "Something went wrong saving your progress. Please try again." }, 500);
};

/**
 * POST /api/progress — save one calendar day.
 *
 *   1. Authenticate (session-derived user, never client-supplied) and validate.
 *   2. Reject dates in the future for the user's time zone.
 *   3. Compute exercise calories deterministically.
 *   4. If food was sent, resolve nutrition BEFORE touching stored rows:
 *      unchanged lines reuse stored values, previewed lines reuse the server
 *      preview cache, only new/changed lines go to the AI (quota-checked).
 *      A line with an unbelievable estimate is left out and named in the
 *      response; the other lines are saved. If every line is like that, the
 *      stored food is kept.
 *      The AI's count and order are verified; totals are never taken from it.
 *   5. One RPC (save_daily_log, security invoker → RLS applies) writes the
 *      day atomically. If food could not be estimated, food is left exactly
 *      as stored and weight + exercises are still saved.
 *
 * Omitted fields keep what is stored; null weight / empty arrays remove.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return json({ error: "Not authenticated" }, 401);

  const body = await request.json().catch(() => null);
  const parsed = ProgressInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Invalid progress data", issues: parsed.error.issues }, 400);
  }
  const input = parsed.data;
  const supabase = await createClient();

  let profile;
  try {
    profile = await fetchProfile(supabase, user.id);
  } catch (err) {
    return serverError("profile", err);
  }
  if (!profile) return json({ error: "Complete your profile before logging progress." }, 400);

  if (isFutureDate(input.logDate, profile.timezone)) {
    return json({ error: "You can't log a day that hasn't happened yet." }, 400);
  }

  let existing;
  try {
    existing = await loadDay(supabase, user.id, input.logDate);
  } catch (err) {
    return serverError("load day", err);
  }

  const bodyWeightKg = input.weightKg ?? existing.dailyLog?.weightKg ?? profile.currentWeightKg;

  const exerciseRows = input.exercises?.map((ex) => ({
    exercise_name: ex.exerciseName,
    sets: ex.sets ?? null,
    reps: ex.reps ?? null,
    duration_minutes: ex.durationMinutes ?? null,
    intensity: ex.intensity,
    estimated_calories: exerciseCalories(ex, bodyWeightKg),
  }));

  let foodRows: Json[] | null = null;
  let nutritionWarning: string | null = null;
  let foodStatus = 200;
  let rejectedFoods: RejectedFood[] = [];
  let canRetry = false;
  if (input.foods) {
    let resolution;
    try {
      resolution = await resolveFoodNutrition(
        supabase,
        input.foods,
        existing.foods.map((f) => ({
          food_name: f.foodName,
          quantity: f.quantity,
          unit: f.unit,
          estimated_calories: f.estimatedCalories,
          protein_g: f.proteinG,
          carbohydrates_g: f.carbohydratesG,
          fat_g: f.fatG,
          confidence: f.confidence,
        }))
      );
    } catch (err) {
      return serverError("nutrition", err);
    }
    if (resolution.ok) rejectedFoods = resolution.rejected;
    if (resolution.ok && resolution.foods.length === 0 && rejectedFoods.length > 0) {
      nutritionWarning = `${rejectedFoods.map((r) => r.message).join(" ")} Your food list was not changed.`;
    } else if (resolution.ok) {
      if (rejectedFoods.length > 0) {
        nutritionWarning = `${rejectedFoods.map((r) => r.message).join(" ")} Everything else was saved.`;
      }
      foodRows = resolution.foods.map((f) => ({
        food_name: f.foodName,
        quantity: f.quantity,
        unit: f.unit,
        estimated_calories: f.estimatedCalories,
        protein_g: f.proteinG,
        carbohydrates_g: f.carbohydratesG,
        fat_g: f.fatG,
        confidence: f.confidence,
      }));
    } else {
      foodStatus = resolution.status === 429 && resolution.reason === "quota_exceeded" ? 429 : 200;
      canRetry = resolution.reason === "ai_error";
      nutritionWarning = `${resolution.message} Your weight and workout were saved; your food list was not changed.`;
    }
  }

  const { error: saveError } = await supabase.rpc("save_daily_log", {
    p_log_date: input.logDate,
    p_update_weight: input.weightKg !== undefined,
    p_weight_kg: input.weightKg ?? null,
    p_exercises: (exerciseRows ?? null) as Json,
    p_foods: foodRows,
  });
  if (saveError) return serverError("save_daily_log", saveError);

  let day;
  try {
    day = await loadDay(supabase, user.id, input.logDate);
  } catch (err) {
    return serverError("reload day", err);
  }

  const foodSaved = input.foods === undefined || foodRows !== null;
  return json(
    {
      ...day,
      foodSaved,
      rejectedFoods,
      canRetry,
      nutritionWarning,
      ...(foodStatus === 429 ? { error: nutritionWarning } : {}),
    },
    foodStatus
  );
}

/**
 * GET /api/progress?date=YYYY-MM-DD → that day's log, exercises, food and totals.
 * GET /api/progress?days=N (1–90, default 30) → daily logs for the last N days
 * in the user's time zone.
 */
export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return json({ error: "Not authenticated" }, 401);

  const { searchParams } = new URL(request.url);
  const supabase = await createClient();

  const date = searchParams.get("date");
  if (date !== null) {
    if (!isISODate(date)) return json({ error: "Invalid date" }, 400);
    try {
      return json(await loadDay(supabase, user.id, date));
    } catch (err) {
      console.error("[progress] GET day", err);
      return json({ error: "Failed to load that day." }, 500);
    }
  }

  const days = Math.min(90, Math.max(1, Math.trunc(Number(searchParams.get("days"))) || 30));
  let profile;
  try {
    profile = await fetchProfile(supabase, user.id);
  } catch (err) {
    console.error("[progress] GET profile", err);
    return json({ error: "Failed to load progress." }, 500);
  }
  const today = todayInTimeZone(profile?.timezone ?? "UTC");

  const { data, error } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", user.id)
    .gte("log_date", addDays(today, -(days - 1)))
    .lte("log_date", today)
    .order("log_date", { ascending: true });

  if (error) {
    console.error("[progress] GET list", error);
    return json({ error: "Failed to load progress." }, 500);
  }

  return json({ dailyLogs: (data || []).map(mapDailyLog) });
}

/** DELETE /api/progress?date=YYYY-MM-DD — deletes the day (children cascade). */
export async function DELETE(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return json({ error: "Not authenticated" }, 401);

  const date = new URL(request.url).searchParams.get("date");
  if (!isISODate(date)) return json({ error: "Invalid date" }, 400);

  const supabase = await createClient();
  // RPC so the profile's current weight is resynced in the same transaction.
  const { data: deleted, error } = await supabase.rpc("delete_daily_log", { p_log_date: date });

  if (error) {
    console.error("[progress] DELETE", error);
    return json({ error: "Failed to delete that day." }, 500);
  }
  if (!deleted) return json({ error: "Nothing is logged for that day." }, 404);
  return json({ deleted: true, date });
}
