import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { FoodEntrySchema } from "@/lib/validations/schemas";
import { nutritionCacheKey, sumNutrition } from "@/lib/calculations/nutrition";
import { resolveFoodNutrition } from "@/lib/server/nutrition";

export const maxDuration = 60;

const RequestSchema = z.object({
  foods: z.array(FoodEntrySchema).min(1, "Add at least one food").max(30, "Too many food entries"),
});

/**
 * POST /api/nutrition — nutrition preview before saving a day.
 * Estimates are cached server-side (nutrition_estimates, RLS per user) so the
 * following save reuses them without another AI call and without trusting
 * any number sent back by the browser. Does not touch the day's log.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid food list" }, { status: 400 });
  }

  const supabase = await createClient();
  let resolution;
  try {
    resolution = await resolveFoodNutrition(supabase, parsed.data.foods, []);
  } catch (err) {
    console.error("[nutrition] preview failed", err);
    return NextResponse.json({ error: "Could not analyze meals right now." }, { status: 500 });
  }
  if (!resolution.ok) {
    return NextResponse.json({ error: resolution.message }, { status: resolution.status });
  }

  const fresh = resolution.foods.filter((f) => f.source === "ai");
  if (fresh.length > 0) {
    const keys = await Promise.all(fresh.map(nutritionCacheKey));
    const rows = new Map(
      fresh.map((f, i) => [
        keys[i],
        {
          user_id: user.id,
          description_key: keys[i],
          estimated_calories: f.estimatedCalories,
          protein_g: f.proteinG,
          carbohydrates_g: f.carbohydratesG,
          fat_g: f.fatG,
          confidence: f.confidence,
          created_at: new Date().toISOString(),
        },
      ])
    );
    const { error } = await supabase
      .from("nutrition_estimates")
      .upsert([...rows.values()], { onConflict: "user_id,description_key" });
    // Non-fatal: the preview is still correct, the save will just re-estimate.
    if (error) console.error("[nutrition] preview cache write failed", error);
  }

  const foods = resolution.foods.map((f) => ({
    foodName: f.foodName,
    quantity: f.quantity,
    unit: f.unit,
    estimatedCalories: f.estimatedCalories,
    proteinG: f.proteinG,
    carbohydratesG: f.carbohydratesG,
    fatG: f.fatG,
    confidence: f.confidence,
  }));
  return NextResponse.json({ foods, totals: sumNutrition(foods) });
}
