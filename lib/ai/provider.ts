import type { DescribedFood, NutritionAnalysis, WeeklyPlan } from "@/types";

/** One food the user typed, in input order. Free text — untrusted. */
export interface NutritionInputItem {
  foodName: string;
  quantity: number;
  unit: string;
}

/**
 * Provider-agnostic AI interface. The rest of the app talks to this
 * interface only — swapping Gemini for another provider means writing a
 * new file that implements `AIProvider` and selecting it in lib/ai/index.ts.
 *
 * Contract: implementations return validated data (see lib/ai/parse.ts).
 * - analyzeNutrition returns exactly one item per input, in input order.
 *   It never returns totals; callers sum per-item values in code.
 * - describeMeal splits free text into foods with a quantity, unit and
 *   estimate each. An empty list means no food was recognised.
 * - generateFitnessPlan returns exactly 7 days, Monday→Sunday. Callers
 *   overwrite dailyCalorieTarget with the deterministic value.
 */
export interface AIProvider {
  readonly name: string;
  analyzeNutrition(items: NutritionInputItem[]): Promise<NutritionAnalysis>;
  describeMeal(text: string): Promise<DescribedFood[]>;
  generateFitnessPlan(input: FitnessPlanPromptInput): Promise<WeeklyPlan>;
  generateInsights(input: InsightsPromptInput): Promise<string[]>;
}

export interface FitnessPlanPromptInput {
  age: number;
  gender: string;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  activityLevel: string;
  fitnessGoal: string;
  calorieTarget: number;
  /** Adult with a BMI below 18.5: the plan must not suggest eating less. */
  underweight: boolean;
  dietaryPreference: string;
  allergies: string | null;
  injuries: string | null;
  recentWeights: { date: string; weightKg: number }[];
  recentWorkouts: { date: string; exerciseName: string; intensity: string }[];
  recentFoods: { date: string; foodName: string; calories: number }[];
}

export interface InsightsPromptInput {
  dailyLogs: {
    date: string;
    weightKg: number | null;
    caloriesConsumed: number;
    caloriesBurned: number;
  }[];
  workoutCount: number;
  goal: string;
}

export type AIErrorKind =
  | "rate_limited"
  | "invalid_response"
  | "upstream_error"
  | "timeout"
  | "not_configured";

/**
 * Thrown when the AI is unavailable, rate-limited, or returns unusable
 * output. `message` is always safe to show to users; `detail` holds the
 * upstream text and is only ever logged server-side.
 */
export class AIProviderError extends Error {
  constructor(
    public readonly kind: AIErrorKind,
    public readonly detail?: string
  ) {
    super(SAFE_MESSAGES[kind]);
    this.name = "AIProviderError";
  }
}

const SAFE_MESSAGES: Record<AIErrorKind, string> = {
  rate_limited: "The AI service is busy right now. Please try again in a minute.",
  invalid_response: "The AI returned an unexpected answer. Please try again.",
  upstream_error: "The AI service is unavailable right now. Please try again shortly.",
  timeout: "The AI took too long to respond. Please try again.",
  not_configured: "AI features are not configured on this server.",
};

/** HTTP status a route should use for an AI failure. */
export function aiErrorStatus(err: AIProviderError): number {
  switch (err.kind) {
    case "rate_limited":
      return 429;
    case "timeout":
      return 504;
    case "not_configured":
      return 503;
    default:
      return 502;
  }
}
