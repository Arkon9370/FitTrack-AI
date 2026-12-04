import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { mapProfile } from "@/lib/mappers";
import { addDays, todayInTimeZone } from "@/lib/dates";
import { aiProvider, AIProviderError } from "@/lib/ai";
import { FITNESS_GOAL_LABELS } from "@/types";

/**
 * GET /api/insights — AI-generated observations from the last 14 days of
 * logs. Only exposes claims the model can ground in the numbers we send it
 * (see lib/ai/prompts.ts). Requires at least a few days of data to be
 * useful; returns a friendly message otherwise instead of calling the AI.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  const today = todayInTimeZone(profileRow ? mapProfile(profileRow).timezone : "UTC");
  const since = addDays(today, -13);
  const { data: logs, error } = await supabase
    .from("daily_logs")
    .select("log_date, weight_kg, calories_consumed, calories_burned")
    .eq("user_id", user.id)
    .gte("log_date", since)
    .order("log_date", { ascending: true });

  if (error) {
    console.error("insights GET error", error);
    return NextResponse.json({ error: "Failed to load history." }, { status: 500 });
  }

  if (!logs || logs.length < 3) {
    return NextResponse.json({
      insights: [],
      message: "Log a few more days of workouts and meals to unlock personalized insights.",
    });
  }

  const { data: logIds } = await supabase
    .from("daily_logs")
    .select("id")
    .eq("user_id", user.id)
    .gte("log_date", since);

  let workoutCount = 0;
  if (logIds && logIds.length > 0) {
    const { count } = await supabase
      .from("exercises")
      .select("id", { count: "exact", head: true })
      .in(
        "daily_log_id",
        logIds.map((l) => l.id)
      );
    workoutCount = count || 0;
  }

  const goal = profileRow ? FITNESS_GOAL_LABELS[mapProfile(profileRow).fitnessGoal] : "General fitness";

  try {
    const insights = await aiProvider.generateInsights({
      dailyLogs: logs.map((l) => ({
        date: l.log_date,
        weightKg: l.weight_kg === null ? null : Number(l.weight_kg),
        caloriesConsumed: l.calories_consumed,
        caloriesBurned: l.calories_burned,
      })),
      workoutCount,
      goal,
    });
    return NextResponse.json({ insights });
  } catch (err) {
    if (err instanceof AIProviderError) {
      const status = err.kind === "rate_limited" ? 429 : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("insights generation error", err);
    return NextResponse.json({ error: "Could not generate insights right now." }, { status: 500 });
  }
}
