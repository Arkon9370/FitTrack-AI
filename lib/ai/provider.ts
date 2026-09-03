import type { NutritionAnalysis, WeeklyPlan } from "@/types";

/**
 * Provider-agnostic AI interface. The rest of the app talks to this
 * interface only — swapping Gemini for another provider means writing a
 * new file that implements `AIProvider`, nothing else changes.
 */
export interface AIProvider {
  analyzeNutrition(foodDescriptions: string[]): Promise<NutritionAnalysis>;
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

/** Thrown when the AI is unavailable, rate-limited, or returns unusable output. */
export class AIProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "rate_limited" | "invalid_response" | "upstream_error" = "upstream_error"
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}
