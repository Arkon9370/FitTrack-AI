import { Type } from "@google/genai";

// These describe the exact JSON shape we force Gemini to return via
// `responseSchema`. They mirror (but are distinct from) the Zod schemas in
// lib/validations/schemas.ts, which re-validate the parsed output server
// side — never trust the model's output just because a schema was passed.

export const nutritionResponseSchema = {
  type: Type.OBJECT,
  properties: {
    foods: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit: { type: Type.STRING },
          estimatedCalories: { type: Type.NUMBER },
          proteinGrams: { type: Type.NUMBER },
          carbohydrateGrams: { type: Type.NUMBER },
          fatGrams: { type: Type.NUMBER },
          confidence: { type: Type.STRING, enum: ["low", "medium", "high"] },
        },
        required: [
          "name",
          "quantity",
          "unit",
          "estimatedCalories",
          "proteinGrams",
          "carbohydrateGrams",
          "fatGrams",
          "confidence",
        ],
      },
    },
    totalCalories: { type: Type.NUMBER },
    totalProteinGrams: { type: Type.NUMBER },
    totalCarbohydrateGrams: { type: Type.NUMBER },
    totalFatGrams: { type: Type.NUMBER },
  },
  required: [
    "foods",
    "totalCalories",
    "totalProteinGrams",
    "totalCarbohydrateGrams",
    "totalFatGrams",
  ],
};

const exerciseSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    sets: { type: Type.NUMBER, nullable: true },
    reps: { type: Type.NUMBER, nullable: true },
    durationMinutes: { type: Type.NUMBER, nullable: true },
    intensity: { type: Type.STRING, enum: ["light", "moderate", "vigorous"] },
  },
  required: ["name", "sets", "reps", "durationMinutes", "intensity"],
};

const daySchema = {
  type: Type.OBJECT,
  properties: {
    day: { type: Type.STRING },
    workout: {
      type: Type.OBJECT,
      properties: {
        focus: { type: Type.STRING },
        exercises: { type: Type.ARRAY, items: exerciseSchema },
      },
      required: ["focus", "exercises"],
    },
    meals: {
      type: Type.OBJECT,
      properties: {
        breakfast: { type: Type.ARRAY, items: { type: Type.STRING } },
        lunch: { type: Type.ARRAY, items: { type: Type.STRING } },
        dinner: { type: Type.ARRAY, items: { type: Type.STRING } },
        snacks: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["breakfast", "lunch", "dinner", "snacks"],
    },
  },
  required: ["day", "workout", "meals"],
};

export const weeklyPlanResponseSchema = {
  type: Type.OBJECT,
  properties: {
    weekGoal: { type: Type.STRING },
    dailyCalorieTarget: { type: Type.NUMBER },
    summary: { type: Type.STRING },
    whyThisPlan: { type: Type.STRING },
    days: { type: Type.ARRAY, items: daySchema },
  },
  required: ["weekGoal", "dailyCalorieTarget", "summary", "whyThisPlan", "days"],
};

export const insightsResponseSchema = {
  type: Type.OBJECT,
  properties: {
    insights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "3-5 short, data-grounded observations",
    },
  },
  required: ["insights"],
};
