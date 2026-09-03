import { GoogleGenAI } from "@google/genai";
import type { NutritionAnalysis, WeeklyPlan } from "@/types";
import { NutritionAnalysisSchema, WeeklyPlanSchema } from "@/lib/validations/schemas";
import {
  buildFitnessPlanPrompt,
  buildInsightsPrompt,
  buildNutritionPrompt,
} from "./prompts";
import {
  insightsResponseSchema,
  nutritionResponseSchema,
  weeklyPlanResponseSchema,
} from "./schemas";
import {
  AIProviderError,
  type AIProvider,
  type FitnessPlanPromptInput,
  type InsightsPromptInput,
} from "./provider";

// Free-tier friendly default. Override with GEMINI_MODEL if needed.
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AIProviderError(
      "GEMINI_API_KEY is not configured on the server.",
      "upstream_error"
    );
  }
  return new GoogleGenAI({ apiKey });
}

async function generateJSON(
  prompt: string,
  responseSchema: object
): Promise<unknown> {
  const ai = getClient();
  let response;
  try {
    response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.4,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/429|quota|rate/i.test(message)) {
      throw new AIProviderError(
        "The AI service is temporarily rate-limited. Please try again shortly.",
        "rate_limited"
      );
    }
    throw new AIProviderError(`AI request failed: ${message}`, "upstream_error");
  }

  const text = response.text;
  if (!text) {
    throw new AIProviderError("The AI returned an empty response.", "invalid_response");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new AIProviderError(
      "The AI returned a response that could not be parsed as JSON.",
      "invalid_response"
    );
  }
}

class GeminiProvider implements AIProvider {
  async analyzeNutrition(foodDescriptions: string[]): Promise<NutritionAnalysis> {
    const prompt = buildNutritionPrompt(foodDescriptions);
    const raw = await generateJSON(prompt, nutritionResponseSchema);
    const parsed = NutritionAnalysisSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AIProviderError(
        "The AI's nutrition analysis did not match the expected format.",
        "invalid_response"
      );
    }
    return parsed.data;
  }

  async generateFitnessPlan(input: FitnessPlanPromptInput): Promise<WeeklyPlan> {
    const prompt = buildFitnessPlanPrompt(input);
    const raw = await generateJSON(prompt, weeklyPlanResponseSchema);
    const parsed = WeeklyPlanSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AIProviderError(
        "The AI's fitness plan did not match the expected format.",
        "invalid_response"
      );
    }
    return parsed.data;
  }

  async generateInsights(input: InsightsPromptInput): Promise<string[]> {
    const prompt = buildInsightsPrompt(input);
    const raw = await generateJSON(prompt, insightsResponseSchema);
    const obj = raw as { insights?: unknown };
    if (!obj || !Array.isArray(obj.insights)) {
      throw new AIProviderError(
        "The AI's insights response did not match the expected format.",
        "invalid_response"
      );
    }
    return obj.insights.filter((i): i is string => typeof i === "string").slice(0, 5);
  }
}

export const geminiProvider = new GeminiProvider();
