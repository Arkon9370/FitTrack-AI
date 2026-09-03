import { geminiProvider } from "./gemini";
import type { AIProvider } from "./provider";

/**
 * Single point of truth for "which AI provider does the app use".
 * To switch providers, implement `AIProvider` in a new file and change
 * this one export — no other file in the app imports Gemini directly.
 */
export const aiProvider: AIProvider = geminiProvider;

export { AIProviderError } from "./provider";
export type { FitnessPlanPromptInput, InsightsPromptInput } from "./provider";
