import type { Database } from "@/types/database";
import { resolveTimeZone } from "@/lib/dates";
import type {
  DailyLog,
  Exercise,
  FitnessPlan,
  FoodEntry,
  Profile,
  WeeklyPlan,
} from "@/types";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type DailyLogRow = Database["public"]["Tables"]["daily_logs"]["Row"];
type ExerciseRow = Database["public"]["Tables"]["exercises"]["Row"];
type FoodEntryRow = Database["public"]["Tables"]["food_entries"]["Row"];
type FitnessPlanRow = Database["public"]["Tables"]["fitness_plans"]["Row"];

export function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    userId: row.user_id,
    age: row.age,
    gender: row.gender as Profile["gender"],
    heightCm: Number(row.height_cm),
    currentWeightKg: Number(row.current_weight_kg),
    targetWeightKg: Number(row.target_weight_kg),
    activityLevel: row.activity_level as Profile["activityLevel"],
    fitnessGoal: row.fitness_goal as Profile["fitnessGoal"],
    timezone: resolveTimeZone(row.timezone),
    displayName: row.display_name ?? null,
    dietaryPreference: row.dietary_preference as Profile["dietaryPreference"],
    allergies: row.allergies ?? null,
    injuries: row.injuries ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapDailyLog(row: DailyLogRow): DailyLog {
  return {
    id: row.id,
    userId: row.user_id,
    logDate: row.log_date,
    weightKg: row.weight_kg === null ? null : Number(row.weight_kg),
    caloriesConsumed: row.calories_consumed,
    caloriesBurned: row.calories_burned,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    dailyLogId: row.daily_log_id,
    exerciseName: row.exercise_name,
    sets: row.sets,
    reps: row.reps,
    durationMinutes: row.duration_minutes === null ? null : Number(row.duration_minutes),
    intensity: row.intensity as Exercise["intensity"],
    estimatedCalories: row.estimated_calories,
    createdAt: row.created_at,
  };
}

export function mapFoodEntry(row: FoodEntryRow): FoodEntry {
  return {
    id: row.id,
    dailyLogId: row.daily_log_id,
    foodName: row.food_name,
    quantity: Number(row.quantity),
    unit: row.unit,
    estimatedCalories: row.estimated_calories,
    proteinG: Number(row.protein_g),
    carbohydratesG: Number(row.carbohydrates_g),
    fatG: Number(row.fat_g),
    confidence: row.confidence as FoodEntry["confidence"],
    createdAt: row.created_at,
  };
}

export function mapFitnessPlan(row: FitnessPlanRow): FitnessPlan {
  return {
    id: row.id,
    userId: row.user_id,
    weekStart: row.week_start,
    weekEnd: row.week_end,
    goal: row.goal,
    calorieTarget: row.calorie_target,
    planJson: row.plan_json as unknown as WeeklyPlan,
    profileKey: row.profile_key ?? null,
    createdAt: row.created_at,
  };
}
