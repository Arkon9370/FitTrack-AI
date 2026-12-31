import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export type QuotaKind = "nutrition" | "insights" | "plan";

export interface QuotaResult {
  allowed: boolean;
  used: number;
  limit: number;
}

const LABELS: Record<QuotaKind, string> = {
  nutrition: "AI nutrition estimates",
  insights: "AI insight refreshes",
  plan: "AI plan generations",
};

export function quotaExceededMessage(kind: QuotaKind, limit: number): string {
  return `You've used today's ${limit} ${LABELS[kind]}. The limit resets at 00:00 UTC.`;
}

/**
 * Atomically consumes one unit of the caller's daily quota via the
 * consume_ai_quota RPC (runs as the user; the DB derives the user from the
 * session and the limit from ai_limits). Throws on database errors.
 */
export async function consumeAIQuota(
  supabase: SupabaseClient<Database>,
  kind: QuotaKind
): Promise<QuotaResult> {
  const { data, error } = await supabase.rpc("consume_ai_quota", { p_kind: kind });
  if (error) throw new Error(`consume_ai_quota failed: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("consume_ai_quota returned no row");
  return { allowed: row.allowed, used: row.used, limit: row.daily_limit };
}

/**
 * Gives back the unit consumed for a call that produced nothing for the user.
 * The database caps refunds per day. Never throws: the caller is already
 * reporting a failure, and a missed refund must not hide it.
 */
export async function refundAIQuota(supabase: SupabaseClient<Database>, kind: QuotaKind): Promise<void> {
  try {
    const { error } = await supabase.rpc("refund_ai_quota", { p_kind: kind });
    if (error) console.error(`[quota] refund ${kind} failed`, error);
  } catch (err) {
    console.error(`[quota] refund ${kind} failed`, err);
  }
}
