// Pure scoring functions for the nutrition benchmark (unit-tested in
// __tests__/evals.test.ts). No network, no files.

import type { Confidence } from "@/types";
import type { GeminiCallStats } from "@/lib/ai/gemini";

export interface ReferenceItem {
  id: string;
  foodName: string;
  quantity: number;
  unit: string;
  group: string;
  fdcId: number;
  kcal: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
}

export interface ReferenceMeal {
  id: string;
  text: string;
  itemIds: string[];
  kcal: number;
}

export interface ItemResult {
  ref: ReferenceItem;
  kcal: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  confidence: Confidence;
}

export interface MealResult {
  ref: ReferenceMeal;
  kcal: number;
  foodCount: number;
}

export interface CalorieScore {
  n: number;
  /** Mean and median of |estimate − reference| / reference, in percent. */
  meanErrorPct: number;
  medianErrorPct: number;
  /** Share of estimates within 20% of the reference, in percent. */
  within20Pct: number;
  /** Mean signed error in percent: positive = estimates run high. */
  biasPct: number;
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Nearest-rank percentile, p in 0–100. */
export function percentile(xs: number[], p: number): number {
  if (xs.length === 0) return NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scoreCalories(pairs: { estimate: number; reference: number }[]): CalorieScore {
  if (pairs.length === 0) return { n: 0, meanErrorPct: NaN, medianErrorPct: NaN, within20Pct: NaN, biasPct: NaN };
  const signed = pairs.map((p) => ((p.estimate - p.reference) / p.reference) * 100);
  const abs = signed.map(Math.abs);
  return {
    n: pairs.length,
    meanErrorPct: round1(mean(abs)),
    medianErrorPct: round1(median(abs)),
    within20Pct: round1((abs.filter((e) => e <= 20).length / abs.length) * 100),
    biasPct: round1(mean(signed)),
  };
}

const pair = (r: ItemResult) => ({ estimate: r.kcal, reference: r.ref.kcal });

export function scoreItems(results: ItemResult[]) {
  const by = (keep: (r: ItemResult) => boolean) => scoreCalories(results.filter(keep).map(pair));
  return {
    all: by(() => true),
    indian: by((r) => r.ref.group === "indian"),
    general: by((r) => r.ref.group === "general"),
    confidence: {
      high: by((r) => r.confidence === "high"),
      medium: by((r) => r.confidence === "medium"),
      low: by((r) => r.confidence === "low"),
    },
    /** Mean absolute error in grams per entry. */
    macroErrorG: results.length
      ? {
          protein: round1(mean(results.map((r) => Math.abs(r.proteinG - r.ref.proteinG)))),
          carbohydrates: round1(mean(results.map((r) => Math.abs(r.carbohydratesG - r.ref.carbohydratesG)))),
          fat: round1(mean(results.map((r) => Math.abs(r.fatG - r.ref.fatG)))),
        }
      : null,
  };
}

export function scoreMeals(results: MealResult[]) {
  return {
    calories: scoreCalories(results.map((r) => ({ estimate: r.kcal, reference: r.ref.kcal }))),
    /** Meals split into the right number of foods, in percent. */
    rightFoodCountPct: results.length
      ? round1((results.filter((r) => r.foodCount === r.ref.itemIds.length).length / results.length) * 100)
      : NaN,
  };
}

/** USD per 1M tokens, paid tier: https://ai.google.dev/gemini-api/docs/pricing (checked 2026-12-23). */
export const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
};

export function summarizeCalls(calls: GeminiCallStats[], prices = PRICES) {
  if (calls.length === 0) return null;
  const inputTokens = calls.reduce((s, c) => s + c.inputTokens, 0);
  const outputTokens = calls.reduce((s, c) => s + c.outputTokens, 0);
  const price = prices[calls[0].model];
  return {
    calls: calls.length,
    medianMs: median(calls.map((c) => c.ms)),
    p95Ms: percentile(calls.map((c) => c.ms), 95),
    inputTokens,
    outputTokens,
    /** Null when the model's price is not listed above. */
    usdPer1000Calls: price
      ? Math.round((((inputTokens * price.input + outputTokens * price.output) / 1e6 / calls.length) * 1000) * 10_000) / 10_000
      : null,
  };
}
