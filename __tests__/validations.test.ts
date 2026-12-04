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
  const egg = {
    index: 1,
    name: "Egg",
    estimatedCalories: 156,
    proteinGrams: 12.6,
    carbohydrateGrams: 1.2,
    fatGrams: 10.6,
    confidence: "high",
  };

  it("validates a well-formed AI response", () => {
    expect(NutritionAnalysisSchema.safeParse({ foods: [egg] }).success).toBe(true);
  });

  it("rejects a response with an invalid confidence value", () => {
    expect(NutritionAnalysisSchema.safeParse({ foods: [{ ...egg, confidence: "extremely-sure" }] }).success).toBe(false);
  });

  it("rejects negative calories (malformed/hallucinated output)", () => {
    expect(NutritionAnalysisSchema.safeParse({ foods: [{ ...egg, estimatedCalories: -50 }] }).success).toBe(false);
  });

  it("rejects oversized strings from the model", () => {
    expect(NutritionAnalysisSchema.safeParse({ foods: [{ ...egg, name: "x".repeat(151) }] }).success).toBe(false);
  });
});

describe("ProgressInputSchema — keep vs replace semantics", () => {
  it("allows omitting weight, exercises and foods (keep stored values)", () => {
    const r = ProgressInputSchema.safeParse({ logDate: "2026-08-20" });
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("weightKg");
    expect(r.data).not.toHaveProperty("foods");
  });
  it("accepts an explicit null weight (clear) and empty arrays (remove all)", () => {
    const r = ProgressInputSchema.safeParse({ logDate: "2026-08-20", weightKg: null, exercises: [], foods: [] });
    expect(r.success).toBe(true);
    expect(r.data?.weightKg).toBeNull();
  });
  it("rejects impossible calendar dates and dates before 2000", () => {
    expect(ProgressInputSchema.safeParse({ logDate: "2026-02-30" }).success).toBe(false);
    expect(ProgressInputSchema.safeParse({ logDate: "1999-12-31" }).success).toBe(false);
  });
  it("bounds free text", () => {
    expect(ProgressInputSchema.safeParse({ logDate: "2026-08-20", foods: [{ foodName: "x".repeat(151), quantity: 1, unit: "cup" }] }).success).toBe(false);
  });
});

describe("ProfileSchema — timezone and display name", () => {
  const base = { age: 28, gender: "female", heightCm: 165, currentWeightKg: 62, targetWeightKg: 58, activityLevel: "moderately_active", fitnessGoal: "lose_weight" };
  it("accepts a valid IANA zone and rejects an invalid one", () => {
    expect(ProfileSchema.safeParse({ ...base, timezone: "Asia/Kolkata" }).success).toBe(true);
    expect(ProfileSchema.safeParse({ ...base, timezone: "Moon/Base" }).success).toBe(false);
  });
  it("limits display name length", () => {
    expect(ProfileSchema.safeParse({ ...base, displayName: "Arka" }).success).toBe(true);
    expect(ProfileSchema.safeParse({ ...base, displayName: "x".repeat(51) }).success).toBe(false);
  });
});
