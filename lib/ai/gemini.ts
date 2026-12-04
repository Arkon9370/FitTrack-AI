import "server-only";
import { ApiError, GoogleGenAI } from "@google/genai";
import type { NutritionAnalysis, WeeklyPlan } from "@/types";
import { buildFitnessPlanPrompt, buildInsightsPrompt, buildNutritionPrompt } from "./prompts";
import { insightsResponseSchema, nutritionResponseSchema, weeklyPlanResponseSchema } from "./schemas";
import { parseInsightsResponse, parseNutritionResponse, parsePlanResponse } from "./parse";
import {
  AIProviderError,
  type AIProvider,
  type FitnessPlanPromptInput,
  type InsightsPromptInput,
  type NutritionInputItem,
} from "./provider";

/**
 * Default model. gemini-2.5-flash was shut down on 2026-12-01 (Google's
 * deprecations page); gemini-3.5-flash-lite is the stable, free-tier
 * replacement Google routes it to. Override with GEMINI_MODEL.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Per-attempt timeout. Two attempts max, so worst case stays well under maxDuration. */
export const GEMINI_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 800;

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
  /** Injected in tests. */
  client?: Pick<GoogleGenAI, "models">;
  sleep?: (ms: number) => Promise<void>;
}

function classify(err: unknown): AIProviderError {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (err instanceof ApiError || typeof (err as { status?: unknown })?.status === "number") {
    const status = (err as { status: number }).status;
    if (status === 429) return new AIProviderError("rate_limited", detail);
    if (status === 408 || status === 504) return new AIProviderError("timeout", detail);
    return new AIProviderError("upstream_error", `HTTP ${status} ${detail}`);
  }
  if (/abort|timeout|timed out/i.test(detail)) return new AIProviderError("timeout", detail);
  return new AIProviderError("upstream_error", detail);
}

/** Transient = worth exactly one retry: 5xx, timeouts, network failures. Not 4xx/429. */
function isTransient(err: AIProviderError): boolean {
  if (err.kind === "timeout") return true;
  if (err.kind !== "upstream_error") return false;
  const status = /HTTP (\d{3})/.exec(err.detail ?? "")?.[1];
  return status ? Number(status) >= 500 : true;
}

export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly client: Pick<GoogleGenAI, "models">;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: GeminiOptions) {
    this.model = opts.model || DEFAULT_GEMINI_MODEL;
    this.timeoutMs = opts.timeoutMs ?? GEMINI_TIMEOUT_MS;
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async attempt(prompt: string, responseSchema: object, maxOutputTokens: number): Promise<unknown> {
    let text: string | undefined;
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema,
          temperature: 0.4,
          maxOutputTokens,
          httpOptions: { timeout: this.timeoutMs },
          abortSignal: AbortSignal.timeout(this.timeoutMs + 1_000),
        },
      });
      text = response.text;
    } catch (err) {
      throw classify(err);
    }
    if (!text) throw new AIProviderError("invalid_response", "empty response text");
    try {
      return JSON.parse(text);
    } catch {
      throw new AIProviderError("invalid_response", `non-JSON response (${text.length} chars)`);
    }
  }

  private async generateJSON(prompt: string, responseSchema: object, maxOutputTokens: number): Promise<unknown> {
    try {
      return await this.attempt(prompt, responseSchema, maxOutputTokens);
    } catch (err) {
      const e = err instanceof AIProviderError ? err : classify(err);
      if (!isTransient(e)) throw e;
      console.warn(`[ai] gemini transient failure, retrying once: ${e.kind} ${e.detail ?? ""}`);
      await this.sleep(RETRY_DELAY_MS);
      return this.attempt(prompt, responseSchema, maxOutputTokens);
    }
  }

  async analyzeNutrition(items: NutritionInputItem[]): Promise<NutritionAnalysis> {
    if (items.length === 0) return { foods: [] };
    const raw = await this.generateJSON(buildNutritionPrompt(items), nutritionResponseSchema, 4096);
    return parseNutritionResponse(raw, items.length);
  }

  async generateFitnessPlan(input: FitnessPlanPromptInput): Promise<WeeklyPlan> {
    const raw = await this.generateJSON(buildFitnessPlanPrompt(input), weeklyPlanResponseSchema, 8192);
    return parsePlanResponse(raw);
  }

  async generateInsights(input: InsightsPromptInput): Promise<string[]> {
    const raw = await this.generateJSON(buildInsightsPrompt(input), insightsResponseSchema, 1024);
    return parseInsightsResponse(raw);
  }
}
