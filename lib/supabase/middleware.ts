import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readPublicEnv } from "@/lib/env";

/** Pages that need a session. Matched as "/x" or "/x/…" (not "/xyz"). */
export const PROTECTED_PREFIXES = ["/dashboard", "/progress", "/plans", "/profile", "/onboarding"];

/** Sign-in pages a signed-in user is bounced away from. */
const AUTH_ONLY_PAGES = ["/login", "/signup", "/forgot-password"];

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * A redirect that keeps any auth cookies Supabase refreshed during this
 * request; otherwise the browser keeps the stale token and the user is
 * logged out (or loops) after the redirect.
 */
function redirectKeepingCookies(url: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

/**
 * Refreshes the Supabase auth session on every request and redirects
 * unauthenticated users away from protected routes. This is the first line
 * of defense; pages/routes check the user again and RLS in Postgres is the
 * real enforcement layer. API routes are never redirected (they return 401).
 *
 * Public routes: /, /login, /signup, /forgot-password, /reset-password
 * (needs the recovery session but handles its absence itself), /auth/*
 * (email confirmation and recovery callbacks) and /api/health.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = readPublicEnv();

  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Do not run code between createServerClient and getUser (Supabase SSR guidance).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  if (!user && isProtectedPath(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("redirectTo", `${path}${request.nextUrl.search}`);
    return redirectKeepingCookies(url, response);
  }

  if (user && AUTH_ONLY_PAGES.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectKeepingCookies(url, response);
  }

  return response;
}
