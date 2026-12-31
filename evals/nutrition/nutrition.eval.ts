/**
 * Scores food estimates against USDA reference values. See evals/README.md.
 *
 *   GEMINI_API_KEY=... npm run eval:nutrition
 *   GEMINI_API_KEY=... GEMINI_MODEL=<model id> npm run eval:nutrition
 *   AI_PROVIDER=mock npm run eval:nutrition      (checks the harness only)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { DEFAULT_GEMINI_MODEL, GeminiProvider, type GeminiCallStats } from "@/lib/ai/gemini";
import { MockProvider } from "@/lib/ai/mock";
import { AIProviderError, type AIProvider, type NutritionInputItem } from "@/lib/ai/provider";
import {
  scoreItems,
  scoreMeals,
  summarizeCalls,
  type ItemResult,
  type MealResult,
  type ReferenceItem,
  type ReferenceMeal,
} from "./metrics";

const here = import.meta.dirname;
const { items, meals } = JSON.parse(readFileSync(path.join(here, "dataset.json"), "utf8")) as {
  items: ReferenceItem[];
  meals: ReferenceMeal[];
};

const isMock = process.env.AI_PROVIDER === "mock";
const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

/** Foods per request: a normal day's list, not the whole dataset at once. */
const BATCH = 8;
/** Pause between calls, to stay under free-tier requests per minute. */
const PAUSE_MS = isMock ? 0 : Number(process.env.EVAL_PAUSE_MS ?? 4_500);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What someone would write first. Shows whether the app's longer prompt earns its tokens. */
const baselinePrompt = (list: NutritionInputItem[]) =>
  `Estimate the calories, protein, carbohydrates and fat of these foods. Return one entry per food, in order, with its index.\n${list
    .map((f, i) => `${i + 1}. ${f.quantity} ${f.unit} ${f.foodName}`)
    .join("\n")}`;

function providerWith(calls: GeminiCallStats[], nutritionPrompt?: typeof baselinePrompt): AIProvider {
  if (isMock) return new MockProvider(() => "ok");
  return new GeminiProvider({ apiKey: apiKey!, model, nutritionPrompt, onCall: (c) => calls.push(c) });
}

let failures = 0;
/** Paces calls and waits out one rate limit. A call that still fails is counted, not hidden. */
async function call<T>(run: () => Promise<T>): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await run();
      await sleep(PAUSE_MS);
      return result;
    } catch (err) {
      const kind = err instanceof AIProviderError ? err.kind : "unknown";
      if (kind === "rate_limited" && attempt === 1) {
        console.warn("rate limited; waiting 60 s");
        await sleep(60_000);
        continue;
      }
      failures++;
      console.error(`call failed: ${kind} ${err instanceof AIProviderError ? err.detail : err}`);
      return null;
    }
  }
}

async function runItems(provider: AIProvider): Promise<ItemResult[]> {
  const results: ItemResult[] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = items.slice(i, i + BATCH);
    const out = await call(() => provider.analyzeNutrition(batch.map(({ foodName, quantity, unit }) => ({ foodName, quantity, unit }))));
    out?.foods.forEach((f, j) =>
      results.push({
        ref: batch[j],
        kcal: f.estimatedCalories,
        proteinG: f.proteinGrams,
        carbohydratesG: f.carbohydrateGrams,
        fatG: f.fatGrams,
        confidence: f.confidence,
      })
    );
  }
  return results;
}

async function runMeals(provider: AIProvider): Promise<MealResult[]> {
  const results: MealResult[] = [];
  for (const ref of meals) {
    const foods = await call(() => provider.describeMeal(ref.text));
    if (foods) results.push({ ref, kcal: foods.reduce((s, f) => s + f.estimatedCalories, 0), foodCount: foods.length });
  }
  return results;
}

it(
  "nutrition accuracy",
  async () => {
    if (!isMock && !apiKey) {
      throw new Error("Set GEMINI_API_KEY to measure accuracy, or AI_PROVIDER=mock to only check that the benchmark runs.");
    }
    const appCalls: GeminiCallStats[] = [];
    const baselineCalls: GeminiCallStats[] = [];
    const mealCalls: GeminiCallStats[] = [];

    const appItems = await runItems(providerWith(appCalls));
    const baselineItems = await runItems(providerWith(baselineCalls, baselinePrompt));
    const mealResults = await runMeals(providerWith(mealCalls));

    const report = {
      model: isMock ? "mock" : model,
      date: new Date().toISOString().slice(0, 10),
      dataset: { items: items.length, meals: meals.length },
      failedCalls: failures,
      appPrompt: { ...scoreItems(appItems), usage: summarizeCalls(appCalls) },
      baselinePrompt: { ...scoreItems(baselineItems), usage: summarizeCalls(baselineCalls) },
      meals: { ...scoreMeals(mealResults), usage: summarizeCalls(mealCalls) },
      worst: [...appItems]
        .sort((a, b) => Math.abs(b.kcal / b.ref.kcal - 1) - Math.abs(a.kcal / a.ref.kcal - 1))
        .slice(0, 10)
        .map((r) => ({ food: `${r.ref.quantity} ${r.ref.unit} ${r.ref.foodName}`, estimate: Math.round(r.kcal), reference: r.ref.kcal, confidence: r.confidence })),
    };

    console.log(JSON.stringify(report, null, 2));
    if (isMock) {
      console.log("\nMOCK RUN: this only shows the benchmark works. These numbers say nothing about Gemini's accuracy.");
    } else {
      const dir = path.join(here, "results");
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${report.date}-${model}.json`);
      writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
    }

    // A benchmark with holes in it is not a result.
    expect(failures).toBe(0);
    expect(appItems).toHaveLength(items.length);
    expect(baselineItems).toHaveLength(items.length);
    expect(mealResults).toHaveLength(meals.length);
  },
  15 * 60_000
);
