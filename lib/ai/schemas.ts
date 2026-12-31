import { Type } from "@google/genai";
import { FOOD_UNITS } from "@/lib/calculations/foodLimits";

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
          index: { type: Type.INTEGER, description: "1-based index of the input item" },
          name: { type: Type.STRING, maxLength: "150" },
          estimatedCalories: { type: Type.NUMBER },
          proteinGrams: { type: Type.NUMBER },
          carbohydrateGrams: { type: Type.NUMBER },
          fatGrams: { type: Type.NUMBER },
          confidence: { type: Type.STRING, enum: ["low", "medium", "high"] },
        },
        required: [
          "index",
          "name",
          "estimatedCalories",
          "proteinGrams",
          "carbohydrateGrams",
          "fatGrams",
          "confidence",
        ],
        propertyOrdering: [
          "index",
          "name",
          "estimatedCalories",
          "proteinGrams",
          "carbohydrateGrams",
          "fatGrams",
          "confidence",
        ],
      },
    },
  },
  required: ["foods"],
};

const nutritionItem = nutritionResponseSchema.properties.foods.items;

export const mealDescriptionResponseSchema = {
  type: Type.OBJECT,
  properties: {
    foods: {
      type: Type.ARRAY,
      maxItems: "30",
      items: {
        type: Type.OBJECT,
        properties: {
          ...nutritionItem.properties,
          quantity: { type: Type.NUMBER },
          unit: { type: Type.STRING, enum: [...FOOD_UNITS] },
        },
        required: [...nutritionItem.required, "quantity", "unit"],
        // Quantity and unit first, so the estimate is written for that amount.
        propertyOrdering: ["index", "name", "quantity", "unit", ...nutritionItem.propertyOrdering.slice(2)],
      },
    },
  },
  required: ["foods"],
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
    days: { type: Type.ARRAY, items: daySchema, minItems: "7", maxItems: "7" },
  },
  required: ["weekGoal", "dailyCalorieTarget", "summary", "whyThisPlan", "days"],
};

export const insightsResponseSchema = {
  type: Type.OBJECT,
  properties: {
    insights: {
      type: Type.ARRAY,
      items: { type: Type.STRING, maxLength: "300" },
      minItems: "1",
      maxItems: "5",
      description: "3-5 short, data-grounded observations",
    },
  },
  required: ["insights"],
};
