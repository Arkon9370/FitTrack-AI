import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { DayEntry } from "@/types";
import { mapDailyLog, mapExercise, mapFoodEntry } from "@/lib/mappers";
import { sumNutrition } from "@/lib/calculations/nutrition";

type Client = SupabaseClient<Database>;

export class DayLoadError extends Error {
  constructor(cause: unknown) {
    super("Failed to load day");
    this.name = "DayLoadError";
    console.error("[day] load failed", cause);
  }
}

/** One calendar day for the signed-in user (RLS-scoped). Throws DayLoadError on query errors. */
export async function loadDay(supabase: Client, userId: string, date: string): Promise<DayEntry> {
  const { data: log, error } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", userId)
    .eq("log_date", date)
    .maybeSingle();
  if (error) throw new DayLoadError(error);
  if (!log) return { date, dailyLog: null, exercises: [], foods: [], totals: sumNutrition([]) };

  const [ex, food] = await Promise.all([
    supabase.from("exercises").select("*").eq("daily_log_id", log.id).order("position").order("created_at"),
    supabase.from("food_entries").select("*").eq("daily_log_id", log.id).order("position").order("created_at"),
  ]);
  if (ex.error) throw new DayLoadError(ex.error);
  if (food.error) throw new DayLoadError(food.error);

  const foods = (food.data ?? []).map(mapFoodEntry);
  return {
    date,
    dailyLog: mapDailyLog(log),
    exercises: (ex.data ?? []).map(mapExercise),
    foods,
    totals: sumNutrition(foods),
  };
}
