import { z } from "zod";
import {
  ADULT_AGE,
  CALORIE_TARGET_MAX,
  CALORIE_TARGET_MIN,
  exerciseMinutes,
  isUnderweightAdult,
  MAX_EXERCISE_MINUTES_PER_DAY,
  minHealthyWeightKg,
} from "@/lib/calculations/calories";
import { FOOD_UNITS, maxQuantityFor, MIN_QUANTITY } from "@/lib/calculations/foodLimits";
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

export const DietaryPreferenceSchema = z.enum(["none", "vegetarian", "eggetarian", "vegan", "pescatarian"]);

/** Optional free text; an empty string clears it. */
const optionalNote = z.string().trim().max(200, "Keep it under 200 characters").optional();

export const ProfileSchema = z.object({
  age: z.coerce.number("Enter your age").int("Enter a whole number").min(13, "Must be at least 13").max(100, "Enter a realistic age"),
  gender: GenderSchema,
  heightCm: z.coerce.number("Enter your height").min(90, "Height seems too low").max(250, "Height seems too high"),
  currentWeightKg: z.coerce.number("Enter your current weight").min(25, "Weight seems too low").max(350, "Weight seems too high"),
  targetWeightKg: z.coerce.number("Enter your target weight").min(25, "Weight seems too low").max(350, "Weight seems too high"),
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
  /** Omitted on update = keep the stored value. */
  dietaryPreference: DietaryPreferenceSchema.optional(),
  allergies: optionalNote,
  injuries: optionalNote,
}).superRefine((p, ctx) => {
  // Never accept a goal of becoming (more) underweight. Adult BMI does not
  // apply to under-18s; they always get maintenance calories instead.
  if (p.age >= ADULT_AGE && p.targetWeightKg < p.currentWeightKg && isUnderweightAdult(p.age, p.heightCm, p.targetWeightKg)) {
    ctx.addIssue({
      code: "custom",
      path: ["targetWeightKg"],
      message: `That is underweight for your height. Choose ${minHealthyWeightKg(p.heightCm)} kg or more, or talk to a doctor first.`,
    });
  }
});
export type ProfileFormValues = z.infer<typeof ProfileSchema>;

export const ExerciseSchema = z.object({
  exerciseName: z.string().trim().min(1, "Exercise name is required").max(100),
  sets: z.coerce.number().int("Sets must be a whole number").min(0, "Sets can't be negative").max(50, "Enter 50 sets or fewer").nullable().optional(),
  reps: z.coerce.number().int("Reps must be a whole number").min(0, "Reps can't be negative").max(500, "Enter 500 reps or fewer").nullable().optional(),
  durationMinutes: z.coerce.number().min(0, "Duration can't be negative").max(600, "One exercise can be at most 600 minutes").nullable().optional(),
  intensity: IntensitySchema,
});

export const FoodEntrySchema = z.object({
  foodName: z.string().trim().min(1, "Food name is required").max(150),
  quantity: z.coerce.number().min(MIN_QUANTITY, "Quantity must be greater than 0"),
  unit: z.string().trim().min(1, "Unit is required").max(30),
}).superRefine((f, ctx) => {
  const max = maxQuantityFor(f.unit);
  if (f.quantity > max) {
    ctx.addIssue({
      code: "custom",
      path: ["quantity"],
      message: `${f.quantity} ${f.unit} of ${f.foodName} looks too much for one day (limit ${max}). Check the quantity.`,
    });
  }
});

export const ProgressInputSchema = z.object({
  logDate: z
    .string()
    .refine(isISODate, "Invalid date")
    .refine((d) => d >= MIN_LOG_DATE, "Date is too far in the past"),
  /** Omitted = keep the stored weight; null = clear it. */
  weightKg: z.number().min(25, "Weight seems too low").max(350, "Weight seems too high").nullable().optional(),
  /** Omitted = keep stored exercises; array (even empty) = replace. */
  exercises: z.array(ExerciseSchema).max(20, "Too many exercises for one day").optional(),
  /** Omitted = keep stored food; array (even empty) = replace. */
  foods: z.array(FoodEntrySchema).max(30, "Too many food entries for one day").optional(),
}).superRefine((day, ctx) => {
  const minutes = (day.exercises ?? []).reduce((sum, ex) => sum + exerciseMinutes(ex), 0);
  if (minutes > MAX_EXERCISE_MINUTES_PER_DAY) {
    ctx.addIssue({
      code: "custom",
      path: ["exercises"],
      message: `That adds up to ${Math.round(minutes / 60)} hours of exercise in one day. Check the durations, sets and reps.`,
    });
  }
});
export type ProgressInputValues = z.infer<typeof ProgressInputSchema>;

// ---- AI structured output validation ----
// Every string the model returns is length-bounded and every number range-
// bounded: AI output is untrusted input that is stored and rendered.

const aiText = (max: number) => z.string().trim().min(1).max(max);
const aiTextList = (maxItems: number, maxLen: number) => z.array(aiText(maxLen)).max(maxItems);

export const NutritionAnalysisItemSchema = z.object({
  /** 1-based position of the input item this estimate answers. */
  index: z.number().int().min(1).max(30),
  name: aiText(150),
  // Only malformed numbers are rejected here. Implausibly large ones are
  // reported for that one food (see exceedsItemLimits), not the whole list.
  estimatedCalories: z.number().min(0).max(1_000_000),
  proteinGrams: z.number().min(0).max(1_000_000),
  carbohydrateGrams: z.number().min(0).max(1_000_000),
  fatGrams: z.number().min(0).max(1_000_000),
  confidence: ConfidenceSchema,
});

/** No totals: they are summed from the per-item values in code. */
export const NutritionAnalysisSchema = z.object({
  foods: z.array(NutritionAnalysisItemSchema).max(30),
});

/** Foods found in a free-text meal description. Empty = no food recognised. */
export const MealDescriptionSchema = z.object({
  foods: z
    .array(
      NutritionAnalysisItemSchema.extend({
        quantity: z.number().positive().max(100_000),
        unit: z.enum(FOOD_UNITS),
      })
    )
    .max(30),
});

export const PlanExerciseSchema = z.object({
  name: aiText(100),
  sets: z.number().int().min(0).max(20).nullable(),
  reps: z.number().int().min(0).max(100).nullable(),
  durationMinutes: z.number().min(0).max(240).nullable(),
  intensity: IntensitySchema,
});

export const WorkoutDaySchema = z.object({
  day: aiText(40),
  workout: z.object({
    focus: aiText(100),
    exercises: z.array(PlanExerciseSchema).max(12),
  }),
  meals: z.object({
    breakfast: aiTextList(6, 200),
    lunch: aiTextList(6, 200),
    dinner: aiTextList(6, 200),
    snacks: aiTextList(6, 200),
  }),
});

export const WeeklyPlanSchema = z.object({
  weekGoal: aiText(200),
  dailyCalorieTarget: z.number().min(0).max(20000), // replaced by the computed target
  summary: aiText(1000),
  whyThisPlan: aiText(1500),
  days: z.array(WorkoutDaySchema).length(7, "A plan must have exactly 7 days"),
});

/** Shape stored in fitness_plans: target already overwritten with the computed one. */
export const StoredWeeklyPlanSchema = WeeklyPlanSchema.extend({
  dailyCalorieTarget: z.number().int().min(CALORIE_TARGET_MIN).max(CALORIE_TARGET_MAX),
});

export const InsightsResponseSchema = z.object({
  insights: z.array(aiText(300)).min(1).max(5),
});

export const FitnessPlanSchema = z.object({
  goal: z.string(),
  calorieTarget: z.number().int().min(CALORIE_TARGET_MIN).max(CALORIE_TARGET_MAX),
  planJson: StoredWeeklyPlanSchema,
});
