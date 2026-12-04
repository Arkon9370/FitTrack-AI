import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/redirect";

/**
 * GET /auth/callback?code=…&next=/path
 *
 * Target of Supabase email links in the PKCE flow (signup confirmation and
 * password recovery, the default for @supabase/ssr): exchanges the one-time
 * code for a session cookie, then continues to `next` (same-origin only).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"), "/dashboard");
  const failure = next.startsWith("/reset-password") ? "link_expired" : "confirm_failed";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.warn("[auth/callback] code exchange failed:", error.message);
  }
  return NextResponse.redirect(new URL(`/login?notice=${failure}`, request.url));
}
