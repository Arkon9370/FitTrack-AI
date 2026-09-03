import { describe, it, expect } from "vitest";
import { ProfileSchema, ProgressInputSchema, NutritionAnalysisSchema } from "@/lib/validations/schemas";

describe("ProfileSchema", () => {
  const valid = {
    age: 28,
    gender: "female",
    heightCm: 165,
    currentWeightKg: 62,
    targetWeightKg: 58,
    activityLevel: "moderately_active",
    fitnessGoal: "lose_weight",
  };

  it("accepts a valid profile", () => {
    expect(ProfileSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects an unrealistic age", () => {
    expect(ProfileSchema.safeParse({ ...valid, age: 5 }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...valid, age: 200 }).success).toBe(false);
  });

  it("rejects non-positive height/weight", () => {
    expect(ProfileSchema.safeParse({ ...valid, heightCm: -10 }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...valid, currentWeightKg: 0 }).success).toBe(false);
  });

  it("rejects an invalid enum value", () => {
    expect(ProfileSchema.safeParse({ ...valid, fitnessGoal: "get_ripped" }).success).toBe(false);
  });
});

describe("ProgressInputSchema", () => {
  it("accepts an entry with exercises and foods", () => {
    const result = ProgressInputSchema.safeParse({
      logDate: "2026-08-20",
      weightKg: 70,
      exercises: [{ exerciseName: "Squats", sets: 4, reps: 12, intensity: "moderate" }],
      foods: [{ foodName: "Rice", quantity: 1, unit: "cup" }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a malformed date", () => {
    const result = ProgressInputSchema.safeParse({
      logDate: "08/20/2026",
      exercises: [],
      foods: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a food entry with zero quantity", () => {
    const result = ProgressInputSchema.safeParse({
      logDate: "2026-08-20",
      exercises: [],
      foods: [{ foodName: "Rice", quantity: 0, unit: "cup" }],
    });
    expect(result.success).toBe(false);
  });
});

describe("NutritionAnalysisSchema", () => {
  it("validates a well-formed AI response", () => {
    const result = NutritionAnalysisSchema.safeParse({
      foods: [
        {
          name: "Egg",
          quantity: 2,
          unit: "pieces",
          estimatedCalories: 156,
          proteinGrams: 12.6,
          carbohydrateGrams: 1.2,
          fatGrams: 10.6,
          confidence: "high",
        },
      ],
      totalCalories: 156,
      totalProteinGrams: 12.6,
      totalCarbohydrateGrams: 1.2,
      totalFatGrams: 10.6,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a response with an invalid confidence value", () => {
    const result = NutritionAnalysisSchema.safeParse({
      foods: [
        {
          name: "Egg",
          quantity: 2,
          unit: "pieces",
          estimatedCalories: 156,
          proteinGrams: 12.6,
          carbohydrateGrams: 1.2,
          fatGrams: 10.6,
          confidence: "extremely-sure",
        },
      ],
      totalCalories: 156,
      totalProteinGrams: 12.6,
      totalCarbohydrateGrams: 1.2,
      totalFatGrams: 10.6,
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative calories (malformed/hallucinated output)", () => {
    const result = NutritionAnalysisSchema.safeParse({
      foods: [],
      totalCalories: -50,
      totalProteinGrams: 0,
      totalCarbohydrateGrams: 0,
      totalFatGrams: 0,
    });
    expect(result.success).toBe(false);
  });
});
