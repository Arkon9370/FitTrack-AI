import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { ProgressInputSchema } from "@/lib/validations/schemas";
import { mapDailyLog, mapExercise, mapFoodEntry, mapProfile } from "@/lib/mappers";
import {
  calculateExerciseCalories,
  estimateCaloriesFromSetsReps,
} from "@/lib/calculations/calories";
import { aiProvider, AIProviderError } from "@/lib/ai";

/**
 * POST /api/progress
 *
 * Pipeline (see README "AI Pipeline" section for the full diagram):
 *   1. Authenticate (session-derived user, never client-supplied)
 *   2. Validate request body with Zod
 *   3. Load the user's profile (needed for MET calorie math + AI context)
 *   4. Upsert the day's daily_logs row
 *   5. Compute + insert exercises deterministically (no AI dependency)
 *   6. If foods were logged, send descriptions to Gemini for nutrition
 *      estimation, validate the structured response, and insert food_entries
 *   7. Recompute and persist the day's calorie totals
 *
 * Consistency note: Supabase's REST API does not expose multi-statement
 * client transactions, so this route performs the writes in a careful order
 * (parent row first, then children) and treats AI/food failures as
 * *partial* success — the workout is never lost just because the AI call
 * failed. The response tells the client exactly what succeeded.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ProgressInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid progress data", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const input = parsed.data;

  const supabase = await createClient();

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError || !profileRow) {
    return NextResponse.json(
      { error: "Complete your profile before logging progress." },
      { status: 400 }
    );
  }
  const profile = mapProfile(profileRow);
  const bodyWeightKg = input.weightKg ?? profile.currentWeightKg;

  // ---- 4. Upsert daily_logs ----
  const { data: dailyLogRow, error: dailyLogError } = await supabase
    .from("daily_logs")
    .upsert(
      {
        user_id: user.id,
        log_date: input.logDate,
        weight_kg: input.weightKg ?? null,
      },
      { onConflict: "user_id,log_date" }
    )
    .select("*")
    .single();

  if (dailyLogError || !dailyLogRow) {
    console.error("daily_log upsert error", dailyLogError);
    return NextResponse.json({ error: "Failed to save today's log." }, { status: 500 });
  }
  const dailyLogId = dailyLogRow.id;

  // ---- 5. Deterministic exercise calories ----
  let caloriesBurned = 0;
  if (input.exercises.length > 0) {
    // Clear existing exercises for this log so re-submitting doesn't duplicate.
    await supabase.from("exercises").delete().eq("daily_log_id", dailyLogId);

    const exerciseRows = input.exercises.map((ex) => {
      const durationMinutes = ex.durationMinutes ?? null;
      const estimatedCalories =
        durationMinutes && durationMinutes > 0
          ? calculateExerciseCalories(ex.intensity, durationMinutes, bodyWeightKg)
          : ex.sets && ex.reps
            ? estimateCaloriesFromSetsReps(ex.sets, ex.reps, ex.intensity, bodyWeightKg)
            : 0;
      caloriesBurned += estimatedCalories;
      return {
        daily_log_id: dailyLogId,
        exercise_name: ex.exerciseName,
        sets: ex.sets ?? null,
        reps: ex.reps ?? null,
        duration_minutes: durationMinutes,
        intensity: ex.intensity,
        estimated_calories: estimatedCalories,
      };
    });

    const { error: exerciseError } = await supabase.from("exercises").insert(exerciseRows);
    if (exerciseError) {
      console.error("exercise insert error", exerciseError);
      return NextResponse.json(
        { error: "Failed to save workout. Your log date was created; please retry." },
        { status: 500 }
      );
    }
  }

  // ---- 6. AI nutrition analysis (best-effort; failures don't lose the workout) ----
  let caloriesConsumed = 0;
  let nutritionWarning: string | null = null;

  if (input.foods.length > 0) {
    await supabase.from("food_entries").delete().eq("daily_log_id", dailyLogId);

    try {
      const descriptions = input.foods.map((f) => `${f.quantity} ${f.unit} ${f.foodName}`);
      const analysis = await aiProvider.analyzeNutrition(descriptions);

      const foodRows = analysis.foods.map((f) => ({
        daily_log_id: dailyLogId,
        food_name: f.name,
        quantity: f.quantity,
        unit: f.unit,
        estimated_calories: Math.round(f.estimatedCalories),
        protein_g: f.proteinGrams,
        carbohydrates_g: f.carbohydrateGrams,
        fat_g: f.fatGrams,
        confidence: f.confidence,
      }));

      if (foodRows.length > 0) {
        const { error: foodError } = await supabase.from("food_entries").insert(foodRows);
        if (foodError) throw foodError;
      }
      caloriesConsumed = Math.round(analysis.totalCalories);
    } catch (err) {
      if (err instanceof AIProviderError) {
        nutritionWarning = err.message;
      } else {
        console.error("nutrition analysis error", err);
        nutritionWarning = "Could not analyze your meals right now. Your workout was saved.";
      }
    }
  }

  // ---- 7. Persist totals ----
  const { data: updatedLog, error: updateError } = await supabase
    .from("daily_logs")
    .update({ calories_consumed: caloriesConsumed, calories_burned: caloriesBurned })
    .eq("id", dailyLogId)
    .select("*")
    .single();

  if (updateError || !updatedLog) {
    console.error("daily_log totals update error", updateError);
    return NextResponse.json({ error: "Failed to save totals." }, { status: 500 });
  }

  const { data: exerciseRows } = await supabase
    .from("exercises")
    .select("*")
    .eq("daily_log_id", dailyLogId);
  const { data: foodRows } = await supabase
    .from("food_entries")
    .select("*")
    .eq("daily_log_id", dailyLogId);

  return NextResponse.json({
    dailyLog: mapDailyLog(updatedLog),
    exercises: (exerciseRows || []).map(mapExercise),
    foods: (foodRows || []).map(mapFoodEntry),
    nutritionWarning,
  });
}

export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const days = Math.min(90, Math.max(1, Number(searchParams.get("days")) || 30));

  const supabase = await createClient();
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().slice(0, 10);

  const { data, error } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", user.id)
    .gte("log_date", sinceStr)
    .order("log_date", { ascending: true });

  if (error) {
    console.error("progress GET error", error);
    return NextResponse.json({ error: "Failed to load progress." }, { status: 500 });
  }

  return NextResponse.json({ dailyLogs: (data || []).map(mapDailyLog) });
}
