import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/redirect";

const TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

/**
 * GET /auth/confirm?token_hash=…&type=signup|recovery|…&next=/path
 *
 * For email templates that link here directly (works even when the link is
 * opened in a different browser from the one that signed up — see
 * DEPLOYMENT.md "Email templates"). Verifies the token server-side.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const fallbackNext = type === "recovery" ? "/reset-password" : "/onboarding";
  const next = safeRedirectPath(searchParams.get("next"), fallbackNext);

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.warn("[auth/confirm] verifyOtp failed:", error.message);
  }
  const notice = type === "recovery" ? "link_expired" : "confirm_failed";
  return NextResponse.redirect(new URL(`/login?notice=${notice}`, request.url));
}
