import { afterEach, describe, expect, it, vi } from "vitest";
import { readPublicEnv, readServerEnv } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("readPublicEnv", () => {
  it("names the missing variable", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    expect(() => readPublicEnv()).toThrow("Missing environment variable NEXT_PUBLIC_SUPABASE_URL");
  });
  it("prefers the publishable key and falls back to the legacy anon key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "legacy-anon");
    expect(readPublicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe("legacy-anon");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_new");
    expect(readPublicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe("sb_publishable_new");
  });
  it("reports both keys missing as the publishable key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect(() => readPublicEnv()).toThrow("Missing environment variable NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });
  it("rejects a non-URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "abc.supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "k");
    expect(() => readPublicEnv()).toThrow(/Invalid environment variable NEXT_PUBLIC_SUPABASE_URL/);
  });
});

describe("readServerEnv", () => {
  it("defaults to gemini and requires its key", () => {
    expect(() => readServerEnv({})).toThrow("Missing environment variable GEMINI_API_KEY");
    expect(readServerEnv({ GEMINI_API_KEY: "k" }).AI_PROVIDER).toBe("gemini");
  });
  it("does not need a key for the mock", () => {
    expect(readServerEnv({ AI_PROVIDER: "mock" }).AI_PROVIDER).toBe("mock");
  });
  it("refuses the mock on Vercel production only", () => {
    expect(() => readServerEnv({ AI_PROVIDER: "mock", VERCEL_ENV: "production" })).toThrow(/not allowed on a Vercel production/);
    expect(readServerEnv({ AI_PROVIDER: "mock", VERCEL_ENV: "preview" }).AI_PROVIDER).toBe("mock");
  });
  it("validates provider and model names", () => {
    expect(() => readServerEnv({ AI_PROVIDER: "openai" })).toThrow(/AI_PROVIDER/);
    expect(() => readServerEnv({ GEMINI_API_KEY: "k", GEMINI_MODEL: "Gemini 3!" })).toThrow(/GEMINI_MODEL/);
  });
});
