import { z } from "zod";
import { CALORIE_TARGET_MAX, CALORIE_TARGET_MIN } from "@/lib/calculations/calories";
import { isISODate, isValidTimeZone, MIN_LOG_DATE } from "@/lib/dates";

export const GenderSchema = z.enum(["male", "female", "other"]);

export const ActivityLevelSchema = z.enum([
  "sedentary",
  "lightly_active",
  "moderately_active",
  "very_active",
]);

export const FitnessGoalSchema = z.enum([
  "lose_weight",
  "maintain_weight",
  "gain_weight",
  "build_muscle",
  "improve_fitness",
]);

export const IntensitySchema = z.enum(["light", "moderate", "vigorous"]);

export const ConfidenceSchema = z.enum(["low", "medium", "high"]);

export const ProfileSchema = z.object({
  age: z.coerce.number().int().min(13, "Must be at least 13").max(100, "Enter a realistic age"),
  gender: GenderSchema,
  heightCm: z.coerce.number().min(90, "Height seems too low").max(250, "Height seems too high"),
  currentWeightKg: z.coerce.number().min(25, "Weight seems too low").max(350, "Weight seems too high"),
  targetWeightKg: z.coerce.number().min(25, "Weight seems too low").max(350, "Weight seems too high"),
  activityLevel: ActivityLevelSchema,
  fitnessGoal: FitnessGoalSchema,
  /** Omitted on update = keep the stored zone. */
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone").optional(),
  /** Empty string clears it. */
  displayName: z
    .string()
    .trim()
    .max(50, "Keep it under 50 characters")
    .optional(),
});
export type ProfileFormValues = z.infer<typeof ProfileSchema>;

export const ExerciseSchema = z.object({
  exerciseName: z.string().trim().min(1, "Exercise name is required").max(100),
  sets: z.coerce.number().int().min(0).max(50).nullable().optional(),
  reps: z.coerce.number().int().min(0).max(500).nullable().optional(),
  durationMinutes: z.coerce.number().min(0).max(600).nullable().optional(),
  intensity: IntensitySchema,
});

export const FoodEntrySchema = z.object({
  foodName: z.string().trim().min(1, "Food name is required").max(150),
  quantity: z.coerce.number().min(0.1, "Quantity must be greater than 0").max(1000),
  unit: z.string().trim().min(1, "Unit is required").max(30),
});

export const ProgressInputSchema = z.object({
  logDate: z
    .string()
    .refine(isISODate, "Invalid date")
    .refine((d) => d >= MIN_LOG_DATE, "Date is too far in the past"),
  weightKg: z.coerce.number().min(25).max(350).nullable().optional(),
  exercises: z.array(ExerciseSchema).max(20, "Too many exercises for one day"),
  foods: z.array(FoodEntrySchema).max(30, "Too many food entries for one day"),
});
export type ProgressInputValues = z.infer<typeof ProgressInputSchema>;

// ---- AI structured output validation ----

export const NutritionAnalysisItemSchema = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  estimatedCalories: z.number().min(0).max(5000),
  proteinGrams: z.number().min(0).max(500),
  carbohydrateGrams: z.number().min(0).max(1000),
  fatGrams: z.number().min(0).max(500),
  confidence: ConfidenceSchema,
});

export const NutritionAnalysisSchema = z.object({
  foods: z.array(NutritionAnalysisItemSchema).max(30),
  totalCalories: z.number().min(0),
  totalProteinGrams: z.number().min(0),
  totalCarbohydrateGrams: z.number().min(0),
  totalFatGrams: z.number().min(0),
});

export const PlanExerciseSchema = z.object({
  name: z.string(),
  sets: z.number().nullable(),
  reps: z.number().nullable(),
  durationMinutes: z.number().nullable(),
  intensity: IntensitySchema,
});

export const WorkoutDaySchema = z.object({
  day: z.string(),
  workout: z.object({
    focus: z.string(),
    exercises: z.array(PlanExerciseSchema).max(15),
  }),
  meals: z.object({
    breakfast: z.array(z.string()).max(10),
    lunch: z.array(z.string()).max(10),
    dinner: z.array(z.string()).max(10),
    snacks: z.array(z.string()).max(10),
  }),
});

export const WeeklyPlanSchema = z.object({
  weekGoal: z.string(),
  dailyCalorieTarget: z.number().min(CALORIE_TARGET_MIN).max(CALORIE_TARGET_MAX),
  summary: z.string(),
  whyThisPlan: z.string(),
  days: z.array(WorkoutDaySchema).min(1).max(7),
});

export const FitnessPlanSchema = z.object({
  goal: z.string(),
  calorieTarget: z.number().int().min(CALORIE_TARGET_MIN).max(CALORIE_TARGET_MAX),
  planJson: WeeklyPlanSchema,
});
