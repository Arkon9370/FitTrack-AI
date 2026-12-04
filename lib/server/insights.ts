import "server-only";
import { createHash } from "node:crypto";
import type { InsightsPromptInput } from "@/lib/ai";

/** Cache key = hash of exactly what the model would see. Any log change → new key. */
export function insightsInputHash(input: InsightsPromptInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
