import { z } from "zod";

/**
 * Environment validation. Values are read lazily (on first use) so `next
 * build` works with placeholder values in CI; the server validates everything
 * at startup in instrumentation.ts and fails with a message naming the
 * variable.
 *
 * NEXT_PUBLIC_* values are referenced literally so Next can inline them into
 * the browser bundle. Nothing else here may be imported by client code.
 */

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

function formatIssues(issues: z.core.$ZodIssue[]): string {
  return issues
    .map((i) => {
      const key = i.path.join(".") || "(env)";
      return i.code === "invalid_type" ? `Missing environment variable ${key}` : `Invalid environment variable ${key}: ${i.message}`;
    })
    .join("\n");
}

const PublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ message: "must be a URL like https://<project>.supabase.co" }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});
export type PublicEnv = z.infer<typeof PublicEnvSchema>;

export function readPublicEnv(): PublicEnv {
  const parsed = PublicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
    // Legacy anon keys still work until Supabase removes them; prefer the publishable key.
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined,
  });
  if (!parsed.success) throw new EnvError(formatIssues(parsed.error.issues));
  return parsed.data;
}

/** "Try the demo" (anonymous sign-in). Also needs anonymous sign-ins enabled in Supabase. */
export function isDemoEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_ENABLED === "true";
}

const ServerEnvSchema = z
  .object({
    AI_PROVIDER: z.enum(["gemini", "mock"]).default("gemini"),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.\-]*$/, "must look like a model id, e.g. gemini-3.5-flash-lite")
      .optional(),
    VERCEL_ENV: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === "gemini" && !env.GEMINI_API_KEY) {
      ctx.addIssue({ code: "invalid_type", expected: "string", path: ["GEMINI_API_KEY"], message: "required when AI_PROVIDER=gemini" });
    }
    if (env.AI_PROVIDER === "mock" && env.VERCEL_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["AI_PROVIDER"], message: "mock is not allowed on a Vercel production deployment" });
    }
  });
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

export function readServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = ServerEnvSchema.safeParse({
    AI_PROVIDER: source.AI_PROVIDER || undefined,
    GEMINI_API_KEY: source.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: source.GEMINI_MODEL || undefined,
    VERCEL_ENV: source.VERCEL_ENV || undefined,
  });
  if (!parsed.success) throw new EnvError(formatIssues(parsed.error.issues));
  return parsed.data;
}
