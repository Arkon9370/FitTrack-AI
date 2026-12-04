import "server-only";
import { readServerEnv } from "@/lib/env";
import { GeminiProvider } from "./gemini";
import { MockProvider } from "./mock";
import type { AIProvider } from "./provider";

/**
 * Single point of truth for "which AI provider does the app use". No other
 * file imports Gemini directly.
 */
let cached: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (cached) return cached;
  const env = readServerEnv();
  if (env.AI_PROVIDER === "mock") {
    // Also rejected by readServerEnv; checked again here so the mock can never
    // serve production traffic even if validation changes.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("AI_PROVIDER=mock is not allowed on a Vercel production deployment");
    }
    cached = new MockProvider();
  } else {
    cached = new GeminiProvider({ apiKey: env.GEMINI_API_KEY!, model: env.GEMINI_MODEL });
  }
  return cached;
}

/** Tests only. */
export function setAIProviderForTests(provider: AIProvider | null) {
  cached = provider;
}

export { AIProviderError, aiErrorStatus } from "./provider";
export type { FitnessPlanPromptInput, InsightsPromptInput, NutritionInputItem } from "./provider";
