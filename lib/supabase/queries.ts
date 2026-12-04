import "server-only";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { mapProfile } from "@/lib/mappers";
import type { Profile } from "@/types";

export class DataLoadError extends Error {
  constructor(what: string, cause?: unknown) {
    super(`Failed to load ${what}`);
    this.name = "DataLoadError";
    if (cause) console.error(`[data] ${what}`, cause);
  }
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Profile for a user: `null` only when it truly does not exist; throws on query errors. */
export async function fetchProfile(supabase: ServerClient, userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new DataLoadError("profile", error);
  return data ? mapProfile(data) : null;
}

/**
 * For protected server pages: redirects to /login without a session and to
 * /onboarding without a profile. A failed query throws (rendered by the
 * nearest error.tsx) instead of being mistaken for "no profile".
 */
export async function requireProfile(): Promise<{ user: User; supabase: ServerClient; profile: Profile }> {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  const profile = await fetchProfile(supabase, user.id);
  if (!profile) redirect("/onboarding");
  return { user, supabase, profile };
}
