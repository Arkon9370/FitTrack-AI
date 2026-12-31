import type { DescribedFood, NutritionAnalysis, WeeklyPlan } from "@/types";
import { WEEKDAYS } from "@/lib/dates";
import { parseInsightsResponse, parseMealDescription, parseNutritionResponse, parsePlanResponse } from "./parse";
import {
  AIProviderError,
  type AIErrorKind,
  type AIProvider,
  type FitnessPlanPromptInput,
  type InsightsPromptInput,
  type NutritionInputItem,
} from "./provider";

/**
 * Deterministic AIProvider for local development, CI and e2e tests
 * (AI_PROVIDER=mock). Never calls the network. Refused on Vercel production
 * (see lib/ai/index.ts and lib/env.ts).
 *
 * Failure modes, for testing error paths:
 * - AI_MOCK_MODE=fail | rate_limit | invalid | timeout applies to every call.
 * - A food/exercise name containing "[mock:fail]", "[mock:rate_limit]",
 *   "[mock:invalid]" or "[mock:timeout]" fails just that request.
 * Outputs go through the same parsers as Gemini, so contracts are identical.
 */

export type MockMode = "ok" | "fail" | "rate_limit" | "invalid" | "timeout";

const MODE_TO_KIND: Record<Exclude<MockMode, "ok" | "invalid">, AIErrorKind> = {
  fail: "upstream_error",
  rate_limit: "rate_limited",
  timeout: "timeout",
};

/** Per-100-unit style table: kcal for quantity 1 of the given unit. */
const KCAL_PER_UNIT: [RegExp, number][] = [
  [/egg/i, 78],
  [/rice/i, 205],
  [/roti|chapati/i, 120],
  [/banana/i, 105],
  [/apple/i, 95],
  [/chicken/i, 165],
  [/milk/i, 103],
  [/oat/i, 150],
  [/dal|lentil/i, 230],
  [/salad/i, 35],
  [/bread|toast/i, 100],
];

function kcalFor(item: NutritionInputItem): number {
  const perUnit = KCAL_PER_UNIT.find(([re]) => re.test(item.foodName))?.[1] ?? 100;
  const unitFactor = /gram/i.test(item.unit) ? 0.01 : /ounce/i.test(item.unit) ? 0.28 : 1;
  return Math.round(perUnit * item.quantity * unitFactor);
}

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: 0.5 };
const UNIT_WORDS: [RegExp, string][] = [
  [/^(?:cups?|glass(?:es)?|mugs?)$/i, "cup"],
  [/^bowls?$/i, "bowl"],
  [/^(?:g|grams?)$/i, "gram(s)"],
  [/^slices?$/i, "slice(s)"],
  [/^(?:tbsp|tablespoons?)$/i, "tbsp"],
];

/** "2 eggs, a bowl of rice" → [{2, piece(s), eggs}, {1, bowl, rice}]. Only parts naming a known food. */
function splitDescription(text: string): NutritionInputItem[] {
  return text
    .split(/,|;|\n|\band\b|\bwith\b/i)
    .map((part) => part.trim().replace(/^(?:i (?:had|ate)|had|ate)\s+/i, ""))
    .filter((part) => KCAL_PER_UNIT.some(([re]) => re.test(part)) || /\[mock:/.test(part))
    .map((part) => {
      const tokens = part.split(/\s+/);
      let quantity = 1;
      const first = tokens[0].toLowerCase();
      if (/^\d+(?:\.\d+)?$/.test(first) || first in NUMBER_WORDS) {
        quantity = NUMBER_WORDS[first] ?? Number(first);
        tokens.shift();
      }
      const unit = UNIT_WORDS.find(([re]) => re.test(tokens[0] ?? ""))?.[1];
      if (unit) tokens.shift();
      if (/^of$/i.test(tokens[0] ?? "")) tokens.shift();
      return { foodName: tokens.join(" ") || part, quantity, unit: unit ?? "piece(s)" };
    });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function estimate(item: NutritionInputItem, i: number) {
  const kcal = kcalFor(item);
  return {
    index: i + 1,
    name: item.foodName.slice(0, 150),
    estimatedCalories: kcal,
    proteinGrams: round1((kcal * 0.2) / 4),
    carbohydrateGrams: round1((kcal * 0.5) / 4),
    fatGrams: round1((kcal * 0.3) / 9),
    confidence: (/gram/i.test(item.unit) ? "high" : "medium") as "high" | "medium",
  };
}

export class MockProvider implements AIProvider {
  readonly name = "mock";
  /** Number of calls per method — handy for asserting "AI was not called". */
  readonly calls = { analyzeNutrition: 0, describeMeal: 0, generateFitnessPlan: 0, generateInsights: 0 };

  constructor(private readonly mode: () => MockMode = () => readMode()) {}

  private check(texts: string[]): "ok" | "invalid" {
    const marker = texts.join(" ").match(/\[mock:(fail|rate_limit|invalid|timeout)\]/)?.[1] as MockMode | undefined;
    const mode = marker ?? this.mode();
    if (mode === "ok" || mode === "invalid") return mode;
    throw new AIProviderError(MODE_TO_KIND[mode], `mock mode ${mode}`);
  }

  async analyzeNutrition(items: NutritionInputItem[]): Promise<NutritionAnalysis> {
    this.calls.analyzeNutrition++;
    if (items.length === 0) return { foods: [] };
    const mode = this.check(items.map((i) => i.foodName));
    const foods = items.map(estimate);
    // "invalid" drops the last item so the count check must reject it.
    return parseNutritionResponse({ foods: mode === "invalid" ? foods.slice(0, -1) : foods }, items.length);
  }

  async describeMeal(text: string): Promise<DescribedFood[]> {
    this.calls.describeMeal++;
    const mode = this.check([text]);
    const foods = splitDescription(text).map((item, i) => ({ ...estimate(item, i), quantity: item.quantity, unit: item.unit }));
    return parseMealDescription(mode === "invalid" ? { foods: null } : { foods });
  }

  async generateFitnessPlan(input: FitnessPlanPromptInput): Promise<WeeklyPlan> {
    this.calls.generateFitnessPlan++;
    const mode = this.check(input.recentWorkouts.map((w) => w.exerciseName));
    const focus = ["Full body strength", "Cardio intervals", "Mobility & core", "Upper body", "Rest / active recovery", "Lower body", "Long easy walk"];
    const days = WEEKDAYS.map((day, i) => ({
      day,
      workout: {
        focus: focus[i],
        exercises:
          i === 4
            ? []
            : [
                { name: i % 2 ? "Brisk walk" : "Bodyweight squats", sets: i % 2 ? null : 3, reps: i % 2 ? null : 12, durationMinutes: i % 2 ? 30 : null, intensity: "moderate" as const },
                { name: "Plank", sets: 3, reps: null, durationMinutes: 1, intensity: "light" as const },
              ],
      },
      meals: {
        breakfast: ["Oats with fruit"],
        lunch: ["Dal, rice and salad"],
        dinner: ["Grilled chicken or paneer with vegetables"],
        snacks: ["Yogurt", "A handful of nuts"],
      },
    }));
    const raw = {
      weekGoal: `${input.fitnessGoal} — steady, sustainable week`,
      // Deliberately wrong: callers must overwrite this with the computed target.
      dailyCalorieTarget: input.calorieTarget + 777,
      summary: `A balanced ${input.activityLevel.toLowerCase()} week built around ${input.calorieTarget} kcal/day.`,
      whyThisPlan: `Based on ${input.recentWorkouts.length} recent workouts and ${input.recentWeights.length} weigh-ins.`,
      days: mode === "invalid" ? days.slice(0, 6) : days,
    };
    return parsePlanResponse(raw);
  }

  async generateInsights(input: InsightsPromptInput): Promise<string[]> {
    this.calls.generateInsights++;
    this.check([]);
    const n = input.dailyLogs.length;
    const avgIn = Math.round(input.dailyLogs.reduce((s, d) => s + d.caloriesConsumed, 0) / Math.max(1, n));
    const avgOut = Math.round(input.dailyLogs.reduce((s, d) => s + d.caloriesBurned, 0) / Math.max(1, n));
    return parseInsightsResponse({
      insights: [
        `You logged ${n} days in this period.`,
        `Your average intake was about ${avgIn} kcal per logged day.`,
        `You burned about ${avgOut} kcal per logged day through exercise.`,
        `You recorded ${input.workoutCount} exercises.`,
      ],
    });
  }
}

function readMode(): MockMode {
  const m = process.env.AI_MOCK_MODE;
  return m === "fail" || m === "rate_limit" || m === "invalid" || m === "timeout" ? m : "ok";
}
