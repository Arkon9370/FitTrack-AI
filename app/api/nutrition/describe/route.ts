import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { normalizeNutrition, sumNutrition } from "@/lib/calculations/nutrition";
import { exceedsItemLimits } from "@/lib/calculations/foodLimits";
import { FoodEntrySchema } from "@/lib/validations/schemas";
import { AIProviderError, aiErrorStatus, getAIProvider } from "@/lib/ai";
import { consumeAIQuota, quotaExceededMessage, refundAIQuota } from "@/lib/server/quota";
import { cacheEstimates, rejectionMessage } from "@/lib/server/nutrition";
import type { DescribedFood } from "@/types";

export const maxDuration = 60;

const RequestSchema = z.object({
  text: z.string().trim().min(3, "Describe what you ate").max(500, "Keep it under 500 characters"),
});

/**
 * POST /api/nutrition/describe — "2 eggs, a bowl of rice and a roti" → food
 * lines with estimates. Nothing is logged: the lines go back to the form for
 * the user to check. The estimates are cached so saving them unchanged needs
 * no second AI call. Uses one unit of the daily "nutrition" quota.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Describe what you ate" }, { status: 400 });
  }

  const supabase = await createClient();
  try {
    const quota = await consumeAIQuota(supabase, "nutrition");
    if (!quota.allowed) {
      return NextResponse.json({ error: quotaExceededMessage("nutrition", quota.limit) }, { status: 429 });
    }
  } catch (err) {
    console.error("[nutrition/describe] quota", err);
    return NextResponse.json({ error: "Food estimates are unavailable right now." }, { status: 503 });
  }

  let described: DescribedFood[];
  try {
    described = await getAIProvider().describeMeal(parsed.data.text);
  } catch (err) {
    await refundAIQuota(supabase, "nutrition");
    if (err instanceof AIProviderError) {
      console.error(`[nutrition/describe] AI ${err.kind}: ${err.detail ?? ""}`);
      return NextResponse.json({ error: err.message }, { status: aiErrorStatus(err) });
    }
    console.error("[nutrition/describe] unexpected AI failure", err);
    return NextResponse.json({ error: "Food estimates are unavailable right now." }, { status: 503 });
  }

  const all = described.map((f) => ({
    foodName: f.name,
    quantity: f.quantity,
    unit: f.unit,
    ...normalizeNutrition({
      estimatedCalories: f.estimatedCalories,
      proteinG: f.proteinGrams,
      carbohydratesG: f.carbohydrateGrams,
      fatG: f.fatGrams,
      confidence: f.confidence,
    }),
  }));
  // Keep only lines the day form would accept as they are.
  const usable = (f: (typeof all)[number]) => FoodEntrySchema.safeParse(f).success && !exceedsItemLimits(f);
  const foods = all.filter(usable);
  const rejected = all.filter((f) => !usable(f)).map((f) => ({ foodName: f.foodName, message: rejectionMessage(f) }));

  if (foods.length === 0) {
    return NextResponse.json(
      { error: rejected[0]?.message ?? "No food found in that. Try something like “2 eggs, a bowl of rice, a roti”." },
      { status: 422 }
    );
  }

  await cacheEstimates(supabase, user.id, foods);
  return NextResponse.json({ foods, totals: sumNutrition(foods), rejected });
}
