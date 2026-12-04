import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";
import { readPublicEnv } from "@/lib/env";

/**
 * Supabase client for Server Components, Route Handlers, and Server Actions.
 * Always derives the authenticated user from the request's cookies —
 * never from client-supplied fields.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const env = readPublicEnv();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // setAll called from a Server Component without a mutable
            // response — safe to ignore because middleware refreshes
            // the session on every request.
          }
        },
      },
    }
  );
}

/**
 * Fetches the current authenticated user server-side, or null.
 * Use this (not getSession) for anything security-sensitive: it verifies
 * the JWT against Supabase Auth rather than trusting the local cookie.
 */
export async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}
