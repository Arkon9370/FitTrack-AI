import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { aiProvider, AIProviderError } from "@/lib/ai";

const RequestSchema = z.object({
  foods: z
    .array(
      z.object({
        foodName: z.string().trim().min(1).max(150),
        quantity: z.coerce.number().min(0.1).max(1000),
        unit: z.string().trim().min(1).max(30),
      })
    )
    .min(1)
    .max(30),
});

/**
 * POST /api/nutrition
 * Standalone nutrition estimate — lets the progress form show a live
 * preview of calories/macros before the user saves the day's log.
 * Does not write to the database.
 */
export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid food list" }, { status: 400 });
  }

  try {
    const descriptions = parsed.data.foods.map((f) => `${f.quantity} ${f.unit} ${f.foodName}`);
    const analysis = await aiProvider.analyzeNutrition(descriptions);
    return NextResponse.json({ analysis });
  } catch (err) {
    if (err instanceof AIProviderError) {
      const status = err.kind === "rate_limited" ? 429 : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("nutrition preview error", err);
    return NextResponse.json({ error: "Could not analyze meals right now." }, { status: 500 });
  }
}
