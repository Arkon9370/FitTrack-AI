import { describe, it, expect } from "vitest";
import {
  calculateBMI,
  bmiCategory,
  calculateBMR,
  calculateTDEE,
  estimateCalorieTarget,
  calculateExerciseCalories,
  estimateCaloriesFromSetsReps,
} from "@/lib/calculations/calories";

describe("calculateBMI", () => {
  it("computes BMI correctly", () => {
    expect(calculateBMI(70, 175)).toBeCloseTo(22.9, 1);
  });
  it("throws on non-positive input", () => {
    expect(() => calculateBMI(0, 175)).toThrow();
    expect(() => calculateBMI(70, 0)).toThrow();
  });
});

describe("bmiCategory", () => {
  it("categorizes correctly", () => {
    expect(bmiCategory(17)).toBe("Underweight");
    expect(bmiCategory(22)).toBe("Healthy Weight");
    expect(bmiCategory(27)).toBe("Overweight");
    expect(bmiCategory(32)).toBe("Obesity");
  });
});

describe("calculateBMR", () => {
  it("matches Mifflin-St Jeor for men", () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
    expect(calculateBMR(80, 180, 30, "male")).toBe(1780);
  });
  it("matches Mifflin-St Jeor for women", () => {
    // 10*60 + 6.25*165 - 5*25 - 161 = 600 + 1031.25 - 125 - 161 = 1345.25 -> rounds to 1345
    expect(calculateBMR(60, 165, 25, "female")).toBe(1345);
  });
});

describe("calculateTDEE", () => {
  it("scales BMR by activity multiplier", () => {
    expect(calculateTDEE(1500, "sedentary")).toBe(Math.round(1500 * 1.2));
    expect(calculateTDEE(1500, "very_active")).toBe(Math.round(1500 * 1.725));
  });
});

describe("estimateCalorieTarget", () => {
  it("applies a deficit for weight loss, clamped to safe bounds", () => {
    const target = estimateCalorieTarget(2200, "lose_weight");
    expect(target).toBe(1700);
    expect(target).toBeGreaterThanOrEqual(1200);
  });
  it("never recommends below the absolute minimum", () => {
    const target = estimateCalorieTarget(1300, "lose_weight");
    expect(target).toBeGreaterThanOrEqual(1200);
  });
  it("applies a surplus for muscle gain", () => {
    expect(estimateCalorieTarget(2200, "build_muscle")).toBe(2550);
  });
  it("keeps TDEE for maintenance", () => {
    expect(estimateCalorieTarget(2200, "maintain_weight")).toBe(2200);
  });
});

describe("calculateExerciseCalories (MET formula)", () => {
  it("computes calories via MET * 3.5 * weight / 200 * duration", () => {
    // moderate MET = 5.5, weight = 70kg, duration = 30min
    // kcal/min = 5.5 * 3.5 * 70 / 200 = 6.7375
    // kcal = 6.7375 * 30 = 202.125 -> rounds to 202
    expect(calculateExerciseCalories("moderate", 30, 70)).toBe(202);
  });
  it("returns 0 for non-positive duration or weight", () => {
    expect(calculateExerciseCalories("moderate", 0, 70)).toBe(0);
    expect(calculateExerciseCalories("moderate", 30, 0)).toBe(0);
  });
  it("scales with intensity", () => {
    const light = calculateExerciseCalories("light", 30, 70);
    const vigorous = calculateExerciseCalories("vigorous", 30, 70);
    expect(vigorous).toBeGreaterThan(light);
  });
});

describe("estimateCaloriesFromSetsReps", () => {
  it("produces a positive, conservative estimate", () => {
    const calories = estimateCaloriesFromSetsReps(4, 12, "moderate", 70);
    expect(calories).toBeGreaterThan(0);
  });
});
