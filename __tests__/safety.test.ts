import { describe, expect, it } from "vitest";
import {
  calorieTargetForProfile,
  exerciseMinutes,
  MAX_EXERCISE_MINUTES_PER_DAY,
  minHealthyWeightKg,
} from "@/lib/calculations/calories";
import { exceedsItemLimits, maxQuantityFor } from "@/lib/calculations/foodLimits";
import { FoodEntrySchema, ProfileSchema, ProgressInputSchema } from "@/lib/validations/schemas";

const person = { age: 30, gender: "female", heightCm: 165, activityLevel: "moderately_active", fitnessGoal: "lose_weight", targetWeightKg: 58 } as const;

describe("calorie target never pushes someone below a healthy weight", () => {
  it("BMI 14.7 with a weight-loss goal gets maintenance, not a deficit (regression)", () => {
    const r = calorieTargetForProfile({ ...person, targetWeightKg: 30 }, 40);
    expect(r.adjustment).toBe("underweight");
    expect(r.target).toBe(r.tdee);
  });

  it("a healthy adult still gets the deficit", () => {
    const r = calorieTargetForProfile(person, 62);
    expect(r.adjustment).toBeNull();
    expect(r.target).toBeLessThan(r.tdee);
  });

  it("BMI just above 18.5 is not treated as underweight", () => {
    const kg = minHealthyWeightKg(165);
    expect(calorieTargetForProfile({ ...person, targetWeightKg: 45 }, kg).adjustment).toBeNull();
    expect(calorieTargetForProfile({ ...person, targetWeightKg: 45 }, kg - 0.2).adjustment).toBe("underweight");
  });

  it("stops the deficit or surplus once the target weight is reached", () => {
    expect(calorieTargetForProfile(person, 58).adjustment).toBe("goal_reached");
    expect(calorieTargetForProfile({ ...person, fitnessGoal: "gain_weight", targetWeightKg: 60 }, 61).adjustment).toBe("goal_reached");
    expect(calorieTargetForProfile({ ...person, fitnessGoal: "gain_weight", targetWeightKg: 65 }, 61).adjustment).toBeNull();
  });

  it("an underweight person who wants to gain keeps the surplus", () => {
    const r = calorieTargetForProfile({ ...person, fitnessGoal: "gain_weight", targetWeightKg: 55 }, 45);
    expect(r.adjustment).toBeNull();
    expect(r.target).toBeGreaterThan(r.tdee);
  });

  it("under-18s get maintenance with a reason", () => {
    const r = calorieTargetForProfile({ ...person, age: 16 }, 62);
    expect(r.adjustment).toBe("minor");
    expect(r.target).toBe(r.tdee);
  });
});

describe("ProfileSchema", () => {
  const profile = { ...person, currentWeightKg: 62 };
  const issue = (over: object) => ProfileSchema.safeParse({ ...profile, ...over }).error?.issues[0];

  it("refuses an underweight target and names the lowest healthy weight", () => {
    const i = issue({ targetWeightKg: 45 });
    expect(i?.path).toEqual(["targetWeightKg"]);
    expect(i?.message).toContain(`${minHealthyWeightKg(165)} kg`);
  });

  it("allows a low target when it is a gain, and does not apply adult BMI to teenagers", () => {
    expect(issue({ currentWeightKg: 42, targetWeightKg: 47, fitnessGoal: "gain_weight" })).toBeUndefined();
    expect(issue({ age: 14, heightCm: 150, currentWeightKg: 42, targetWeightKg: 40 })).toBeUndefined();
  });

  it("an empty number field asks for the value instead of a range error (regression)", () => {
    expect(issue({ age: undefined })?.message).toBe("Enter your age");
    expect(issue({ heightCm: undefined })?.message).toBe("Enter your height");
  });
});

describe("implausible entries", () => {
  it("names the food whose quantity is too large", () => {
    const r = FoodEntrySchema.safeParse({ foodName: "Rice", quantity: 100, unit: "cup" });
    expect(r.error?.issues[0].message).toContain("100 cup of Rice");
    expect(FoodEntrySchema.safeParse({ foodName: "Grapes", quantity: 60, unit: "piece(s)" }).success).toBe(true);
    expect(FoodEntrySchema.safeParse({ foodName: "Rice", quantity: 400, unit: "gram(s)" }).success).toBe(true);
    expect(maxQuantityFor("Cup ")).toBe(20);
  });

  it("flags estimates the database would refuse", () => {
    const ok = { estimatedCalories: 5000, proteinG: 1, carbohydratesG: 1, fatG: 1 };
    expect(exceedsItemLimits(ok)).toBe(false);
    expect(exceedsItemLimits({ ...ok, estimatedCalories: 5001 })).toBe(true);
    expect(exceedsItemLimits({ ...ok, fatG: 501 })).toBe(true);
  });

  it("caps exercise at 16 hours a day, counting sets and reps (regression: 200 h accepted)", () => {
    const day = (exercises: object[]) => ProgressInputSchema.safeParse({ logDate: "2026-12-01", exercises });
    const run = (min: number) => ({ exerciseName: "Run", durationMinutes: min, intensity: "vigorous" });
    expect(day(Array(20).fill(run(600))).error?.issues[0].message).toContain("200 hours");
    expect(day([run(600), run(360)]).success).toBe(true);
    expect(day([run(600), run(361)]).success).toBe(false);
    expect(exerciseMinutes({ sets: 50, reps: 500 }) * 1).toBeGreaterThan(MAX_EXERCISE_MINUTES_PER_DAY);
    expect(day([{ exerciseName: "Squat", sets: 50, reps: 500, intensity: "light" }]).success).toBe(false);
  });
});
