import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const sb = vi.hoisted(() => ({
  exchange: vi.fn(),
  verify: vi.fn(),
  tableError: null as null | { message: string },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { exchangeCodeForSession: sb.exchange, verifyOtp: sb.verify },
  }),
  getAuthenticatedUser: async () => null,
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    from: () => ({ select: () => ({ limit: async () => ({ data: [], error: sb.tableError }) }) }),
  }),
}));

import { GET as callback } from "@/app/auth/callback/route";
import { GET as confirm } from "@/app/auth/confirm/route";
import { GET as health } from "@/app/api/health/route";

const req = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));
const location = (res: Response) => {
  const u = new URL(res.headers.get("location")!);
  return u.pathname + u.search;
};

beforeEach(() => {
  sb.exchange.mockReset().mockResolvedValue({ error: null });
  sb.verify.mockReset().mockResolvedValue({ error: null });
  sb.tableError = null;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("AI_PROVIDER", "mock");
});

describe("/auth/callback", () => {
  it("exchanges the code and continues to next", async () => {
    const res = await callback(req("/auth/callback?code=abc&next=/onboarding"));
    expect(sb.exchange).toHaveBeenCalledWith("abc");
    expect(location(res)).toBe("/onboarding");
  });
  it("never redirects off-site via next", async () => {
    expect(location(await callback(req("/auth/callback?code=abc&next=//evil.com")))).toBe("/dashboard");
    expect(location(await callback(req("/auth/callback?code=abc&next=https://evil.com")))).toBe("/dashboard");
  });
  it("sends failures to /login with a notice", async () => {
    sb.exchange.mockResolvedValue({ error: { message: "expired" } });
    expect(location(await callback(req("/auth/callback?code=bad&next=/onboarding")))).toBe("/login?notice=confirm_failed");
    expect(location(await callback(req("/auth/callback?code=bad&next=/reset-password")))).toBe("/login?notice=link_expired");
    expect(location(await callback(req("/auth/callback")))).toBe("/login?notice=confirm_failed");
  });
});

describe("/auth/confirm", () => {
  it("verifies token_hash and defaults recovery to /reset-password", async () => {
    const res = await confirm(req("/auth/confirm?token_hash=h&type=recovery"));
    expect(sb.verify).toHaveBeenCalledWith({ type: "recovery", token_hash: "h" });
    expect(location(res)).toBe("/reset-password");
  });
  it("rejects unknown types without calling Supabase", async () => {
    expect(location(await confirm(req("/auth/confirm?token_hash=h&type=admin")))).toBe("/login?notice=confirm_failed");
    expect(sb.verify).not.toHaveBeenCalled();
  });
});

describe("GET /api/health", () => {
  it("reports ok without leaking configuration", async () => {
    const res = await health();
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    expect(text).toContain('"status":"ok"');
    expect(text).not.toMatch(/supabase\.co|sb_publishable|gemini|AI_PROVIDER|mock/i);
  });
  it("returns 503 degraded when the database is unreachable or config is missing", async () => {
    sb.tableError = { message: "connection refused to db.internal:5432" };
    const res = await health();
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("5432");
    sb.tableError = null;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const missing = await health();
    expect(missing.status).toBe(503);
    expect(JSON.stringify(await missing.json())).not.toContain("NEXT_PUBLIC");
  });
});
