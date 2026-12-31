import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { fetchProfile } from "@/lib/supabase/queries";
import { addDays, todayInTimeZone } from "@/lib/dates";
import { getAIProvider, AIProviderError, aiErrorStatus, type InsightsPromptInput } from "@/lib/ai";
import { consumeAIQuota, quotaExceededMessage, refundAIQuota } from "@/lib/server/quota";
import { insightsInputHash } from "@/lib/server/insights";
import { FITNESS_GOAL_LABELS } from "@/types";

export const maxDuration = 60;

const MIN_DAYS = 3;

/**
 * GET /api/insights — AI observations on the last 14 days (user's time zone).
 * Results are cached per user and reused until the underlying logs change,
 * so loading the dashboard does not call the AI every time.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();
  let profile;
  try {
    profile = await fetchProfile(supabase, user.id);
  } catch (err) {
    console.error("[insights] profile", err);
    return NextResponse.json({ error: "Failed to load history." }, { status: 500 });
  }

  const today = todayInTimeZone(profile?.timezone ?? "UTC");
  const { data: logs, error } = await supabase
    .from("daily_logs")
    .select("id, log_date, weight_kg, calories_consumed, calories_burned")
    .eq("user_id", user.id)
    .gte("log_date", addDays(today, -13))
    .lte("log_date", today)
    .order("log_date", { ascending: true });

  if (error) {
    console.error("[insights] logs", error);
    return NextResponse.json({ error: "Failed to load history." }, { status: 500 });
  }

  if (!logs || logs.length < MIN_DAYS) {
    return NextResponse.json({
      insights: [],
      message: "Log a few more days of workouts and meals to unlock personalized insights.",
    });
  }

  const { count, error: countError } = await supabase
    .from("exercises")
    .select("id", { count: "exact", head: true })
    .in("daily_log_id", logs.map((l) => l.id));
  if (countError) {
    console.error("[insights] exercise count", countError);
    return NextResponse.json({ error: "Failed to load history." }, { status: 500 });
  }

  const input: InsightsPromptInput = {
    dailyLogs: logs.map((l) => ({
      date: l.log_date,
      weightKg: l.weight_kg === null ? null : Number(l.weight_kg),
      caloriesConsumed: l.calories_consumed,
      caloriesBurned: l.calories_burned,
    })),
    workoutCount: count ?? 0,
    goal: profile ? FITNESS_GOAL_LABELS[profile.fitnessGoal] : "General fitness",
  };
  const hash = insightsInputHash(input);

  const { data: cached, error: cacheError } = await supabase
    .from("insight_cache")
    .select("input_hash, insights, generated_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (cacheError) console.error("[insights] cache read failed; regenerating", cacheError);
  if (cached && cached.input_hash === hash && Array.isArray(cached.insights)) {
    return NextResponse.json({ insights: cached.insights, cached: true, generatedAt: cached.generated_at });
  }

  try {
    const quota = await consumeAIQuota(supabase, "insights");
    if (!quota.allowed) {
      return NextResponse.json({ error: quotaExceededMessage("insights", quota.limit) }, { status: 429 });
    }
  } catch (err) {
    console.error("[insights] quota", err);
    return NextResponse.json({ error: "Could not generate insights right now." }, { status: 500 });
  }

  let insights: string[];
  try {
    insights = await getAIProvider().generateInsights(input);
  } catch (err) {
    await refundAIQuota(supabase, "insights");
    if (err instanceof AIProviderError) {
      console.error(`[insights] AI ${err.kind}: ${err.detail ?? ""}`);
      return NextResponse.json({ error: err.message }, { status: aiErrorStatus(err) });
    }
    console.error("[insights] generation error", err);
    return NextResponse.json({ error: "Could not generate insights right now." }, { status: 500 });
  }

  const generatedAt = new Date().toISOString();
  const { error: writeError } = await supabase
    .from("insight_cache")
    .upsert({ user_id: user.id, input_hash: hash, insights, generated_at: generatedAt }, { onConflict: "user_id" });
  if (writeError) console.error("[insights] cache write failed", writeError);

  return NextResponse.json({ insights, cached: false, generatedAt });
}
