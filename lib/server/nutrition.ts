import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { Confidence } from "@/types";
import { getAIProvider, AIProviderError } from "@/lib/ai";
import { foodKey, normalizeNutrition, nutritionCacheKey, type FoodNutrition } from "@/lib/calculations/nutrition";
import { consumeAIQuota, quotaExceededMessage } from "./quota";

export interface FoodLine {
  foodName: string;
  quantity: number;
  unit: string;
}

export interface ResolvedFood extends FoodLine, FoodNutrition {
  /** Where the numbers came from — for tests and logging. */
  source: "stored" | "preview" | "ai";
}

export type FoodResolution =
  | { ok: true; foods: ResolvedFood[]; aiItems: number }
  | {
      ok: false;
      reason: "ai_error" | "quota_exceeded";
      message: string;
      status: number;
    };

/** Preview estimates older than this are not reused on save. */
const PREVIEW_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Client = SupabaseClient<Database>;
type StoredFood = Pick<
  Database["public"]["Tables"]["food_entries"]["Row"],
  "food_name" | "quantity" | "unit" | "estimated_calories" | "protein_g" | "carbohydrates_g" | "fat_g" | "confidence"
>;

/**
 * Works out nutrition for each food line, calling the AI only for lines that
 * are new or changed:
 *   1. a line identical (by foodKey) to a stored entry of the same day reuses it;
 *   2. otherwise a fresh server-side preview estimate (POST /api/nutrition) is reused;
 *   3. the rest go to the AI in one call, after consuming one unit of quota.
 * Never trusts calorie numbers from the client. Never writes anything.
 */
export async function resolveFoodNutrition(
  supabase: Client,
  lines: FoodLine[],
  stored: StoredFood[]
): Promise<FoodResolution> {
  const pool = new Map<string, StoredFood[]>();
  for (const s of stored) {
    const k = foodKey({ foodName: s.food_name, quantity: Number(s.quantity), unit: s.unit });
    pool.set(k, [...(pool.get(k) ?? []), s]);
  }

  const result: (ResolvedFood | null)[] = lines.map((line) => {
    const match = pool.get(foodKey(line))?.shift();
    if (!match) return null;
    return {
      ...line,
      ...normalizeNutrition({
        estimatedCalories: match.estimated_calories,
        proteinG: Number(match.protein_g),
        carbohydratesG: Number(match.carbohydrates_g),
        fatG: Number(match.fat_g),
        confidence: match.confidence as Confidence,
      }),
      source: "stored",
    };
  });

  const cacheKeys = await Promise.all(lines.map(nutritionCacheKey));
  const missingKeys = [...new Set(cacheKeys.filter((_, i) => !result[i]))];
  if (missingKeys.length > 0) {
    const { data: previews, error } = await supabase
      .from("nutrition_estimates")
      .select("*")
      .in("description_key", missingKeys)
      .gte("created_at", new Date(Date.now() - PREVIEW_MAX_AGE_MS).toISOString());
    if (error) {
      console.error("[nutrition] preview cache lookup failed; continuing without it", error);
    }
    const byKey = new Map((previews ?? []).map((p) => [p.description_key, p]));
    lines.forEach((line, i) => {
      if (result[i]) return;
      const p = byKey.get(cacheKeys[i]);
      if (!p) return;
      result[i] = {
        ...line,
        ...normalizeNutrition({
          estimatedCalories: p.estimated_calories,
          proteinG: Number(p.protein_g),
          carbohydratesG: Number(p.carbohydrates_g),
          fatG: Number(p.fat_g),
          confidence: p.confidence as Confidence,
        }),
        source: "preview",
      };
    });
  }

  const todo = lines.map((line, i) => ({ line, i })).filter(({ i }) => !result[i]);
  if (todo.length === 0) return { ok: true, foods: result as ResolvedFood[], aiItems: 0 };

  // Any failure from here on (quota check, provider setup, the AI itself) is
  // reported as "food not estimated" so the caller can still save the rest.
  let quota;
  try {
    quota = await consumeAIQuota(supabase, "nutrition");
  } catch (err) {
    console.error("[nutrition] quota check failed", err);
    return { ok: false, reason: "ai_error", message: "Food estimates are unavailable right now.", status: 503 };
  }
  if (!quota.allowed) {
    return { ok: false, reason: "quota_exceeded", message: quotaExceededMessage("nutrition", quota.limit), status: 429 };
  }

  try {
    const analysis = await getAIProvider().analyzeNutrition(todo.map(({ line }) => line));
    todo.forEach(({ line, i }, j) => {
      const est = analysis.foods[j];
      result[i] = {
        ...line,
        ...normalizeNutrition({
          estimatedCalories: est.estimatedCalories,
          proteinG: est.proteinGrams,
          carbohydratesG: est.carbohydrateGrams,
          fatG: est.fatGrams,
          confidence: est.confidence,
        }),
        source: "ai",
      };
    });
  } catch (err) {
    if (err instanceof AIProviderError) {
      console.error(`[nutrition] AI ${err.kind}: ${err.detail ?? ""}`);
      return { ok: false, reason: "ai_error", message: err.message, status: err.kind === "rate_limited" ? 429 : 502 };
    }
    console.error("[nutrition] unexpected AI failure", err);
    return { ok: false, reason: "ai_error", message: "Food estimates are unavailable right now.", status: 503 };
  }
  return { ok: true, foods: result as ResolvedFood[], aiItems: todo.length };
}
