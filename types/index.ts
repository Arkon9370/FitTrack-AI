// Core domain types shared between client and server.
// Keep these in sync with the PostgreSQL schema in supabase/migrations

export type Gender = "male" | "female" | "other";

export type ActivityLevel =
  | "sedentary"
  | "lightly_active"
  | "moderately_active"
  | "very_active";

export type FitnessGoal =
  | "lose_weight"
  | "maintain_weight"
  | "gain_weight"
  | "build_muscle"
  | "improve_fitness";

/** "vegetarian" excludes eggs, as is usual in India; "eggetarian" allows them. */
export type DietaryPreference = "none" | "vegetarian" | "eggetarian" | "vegan" | "pescatarian";

export type Intensity = "light" | "moderate" | "vigorous";

export type Confidence = "low" | "medium" | "high";

export interface Profile {
  id: string;
  userId: string;
  age: number;
  gender: Gender;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  fitnessGoal: FitnessGoal;
  /** IANA time zone; decides the user's "today" and week bounds. */
  timezone: string;
  displayName: string | null;
  dietaryPreference: DietaryPreference;
  /** Comma-separated free text, e.g. "peanuts, milk". */
  allergies: string | null;
  injuries: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyLog {
  id: string;
  userId: string;
  logDate: string; // YYYY-MM-DD
  weightKg: number | null;
  caloriesConsumed: number;
  caloriesBurned: number;
  createdAt: string;
  updatedAt: string;
}

export interface Exercise {
  id: string;
  dailyLogId: string;
  exerciseName: string;
  sets: number | null;
  reps: number | null;
  durationMinutes: number | null;
  intensity: Intensity;
  estimatedCalories: number;
  createdAt: string;
}

export interface FoodEntry {
  id: string;
  dailyLogId: string;
  foodName: string;
  quantity: number;
  unit: string;
  estimatedCalories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  confidence: Confidence;
  createdAt: string;
}

export interface FitnessPlan {
  id: string;
  userId: string;
  weekStart: string;
  weekEnd: string;
  goal: string;
  calorieTarget: number;
  planJson: WeeklyPlan;
  /** Fingerprint of the profile the plan was built from; null for older plans. */
  profileKey: string | null;
  createdAt: string;
}

/** Everything stored for one calendar day. */
export interface DayEntry {
  date: string;
  dailyLog: DailyLog | null;
  exercises: Exercise[];
  foods: FoodEntry[];
  totals: { calories: number; proteinG: number; carbohydratesG: number; fatG: number };
}

// ---- AI structured output shapes ----

export interface NutritionAnalysisItem {
  /** 1-based input position this estimate answers (verified in code). */
  index: number;
  name: string;
  estimatedCalories: number;
  proteinGrams: number;
  carbohydrateGrams: number;
  fatGrams: number;
  confidence: Confidence;
}

/** One food found in a free-text meal description, with its estimate. */
export interface DescribedFood extends NutritionAnalysisItem {
  quantity: number;
  unit: string;
}

/** Per-item estimates only — totals are always summed in code. */
export interface NutritionAnalysis {
  foods: NutritionAnalysisItem[];
}

export interface PlanExercise {
  name: string;
  sets: number | null;
  reps: number | null;
  durationMinutes: number | null;
  intensity: Intensity;
}

export interface DayMeals {
  breakfast: string[];
  lunch: string[];
  dinner: string[];
  snacks: string[];
}

export interface WorkoutDay {
  day: string;
  workout: {
    focus: string;
    exercises: PlanExercise[];
  };
  meals: DayMeals;
}

export interface WeeklyPlan {
  weekGoal: string;
  dailyCalorieTarget: number;
  summary: string;
  whyThisPlan: string;
  days: WorkoutDay[];
}

// ---- Input payloads (client -> API) ----

export interface ExerciseInput {
  exerciseName: string;
  sets?: number | null;
  reps?: number | null;
  durationMinutes?: number | null;
  intensity: Intensity;
}

export interface FoodInput {
  foodName: string;
  quantity: number;
  unit: string;
}

/**
 * POST /api/progress body. Omitted field = keep what is stored;
 * `weightKg: null` / empty arrays = intentional removal.
 */
export interface ProgressInput {
  logDate: string;
  weightKg?: number | null;
  exercises?: ExerciseInput[];
  foods?: FoodInput[];
}

export const ACTIVITY_LEVEL_LABELS: Record<ActivityLevel, string> = {
  sedentary: "Sedentary",
  lightly_active: "Lightly Active",
  moderately_active: "Moderately Active",
  very_active: "Very Active",
};

export const FITNESS_GOAL_LABELS: Record<FitnessGoal, string> = {
  lose_weight: "Lose Weight",
  maintain_weight: "Maintain Weight",
  gain_weight: "Gain Weight",
  build_muscle: "Build Muscle",
  improve_fitness: "Improve General Fitness",
};

export const DIETARY_PREFERENCE_LABELS: Record<DietaryPreference, string> = {
  none: "No restriction",
  vegetarian: "Vegetarian (no eggs)",
  eggetarian: "Vegetarian + eggs",
  vegan: "Vegan",
  pescatarian: "Pescatarian",
};

// Multiplier used to estimate TDEE from BMR based on activity level.
export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
};
