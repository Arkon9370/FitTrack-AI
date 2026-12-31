import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { median, percentile, scoreCalories, scoreItems, scoreMeals, summarizeCalls, type ReferenceItem, type ReferenceMeal } from "@/evals/nutrition/metrics";
import { FoodEntrySchema } from "@/lib/validations/schemas";

const { items, meals } = JSON.parse(readFileSync("evals/nutrition/dataset.json", "utf8")) as { items: ReferenceItem[]; meals: ReferenceMeal[] };

describe("benchmark metrics", () => {
  it("computes error, bias and the within-20% share", () => {
    const s = scoreCalories([
      { estimate: 110, reference: 100 },
      { estimate: 80, reference: 100 },
      { estimate: 150, reference: 100 },
    ]);
    expect(s).toEqual({ n: 3, meanErrorPct: 26.7, medianErrorPct: 20, within20Pct: 66.7, biasPct: 13.3 });
  });

  it("median and percentile", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
  });

  it("splits by group and confidence, and scores meals by food count", () => {
    const [a, b] = items;
    const result = (ref: ReferenceItem, factor: number, confidence: "high" | "low") => ({
      ref, kcal: ref.kcal * factor, proteinG: ref.proteinG, carbohydratesG: ref.carbohydratesG, fatG: ref.fatG + 2, confidence,
    });
    const s = scoreItems([result(a, 1, "high"), result(b, 1.5, "low")]);
    expect(s.confidence.high.meanErrorPct).toBe(0);
    expect(s.confidence.low.meanErrorPct).toBe(50);
    expect(s.macroErrorG).toEqual({ protein: 0, carbohydrates: 0, fat: 2 });
    expect(scoreMeals([{ ref: meals[0], kcal: meals[0].kcal, foodCount: 2 }])).toMatchObject({ rightFoodCountPct: 0, calories: { meanErrorPct: 0 } });
  });

  it("prices calls from tokens, and reports null for a model without a listed price", () => {
    const call = { call: "nutrition" as const, model: "m", ms: 900, inputTokens: 1000, outputTokens: 400 };
    expect(summarizeCalls([call], { m: { input: 0.3, output: 2.5 } })?.usdPer1000Calls).toBe(1.3);
    expect(summarizeCalls([call], {})?.usdPer1000Calls).toBeNull();
  });
});

describe("benchmark dataset", () => {
  it("has 64 unique foods and 12 meals the app itself would accept", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(64);
    expect(items.filter((i) => i.group === "indian")).toHaveLength(25);
    for (const i of items) expect(FoodEntrySchema.safeParse(i).success, i.id).toBe(true);
    expect(meals).toHaveLength(12);
  });

  it("calories agree with the macros (4/4/9), so no row was copied wrongly", () => {
    for (const i of items) {
      const fromMacros = i.proteinG * 4 + i.carbohydratesG * 4 + i.fatG * 9;
      expect(Math.abs(fromMacros - i.kcal) / i.kcal, i.id).toBeLessThan(0.25);
    }
  });

  it("meal totals are the sum of their foods", () => {
    const kcal = new Map(items.map((i) => [i.id, i.kcal]));
    for (const m of meals) expect(m.itemIds.reduce((s, id) => s + kcal.get(id)!, 0), m.id).toBe(m.kcal);
  });
});
