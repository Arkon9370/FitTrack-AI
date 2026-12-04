import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.hoisted(() => ({ user: null as null | { id: string }, refresh: false }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { cookies: { setAll: (c: { name: string; value: string; options: object }[]) => void } }) => ({
    auth: {
      getUser: async () => {
        // Simulate Supabase rotating the session during getUser().
        if (auth.refresh) opts.cookies.setAll([{ name: "sb-test-auth-token", value: "fresh", options: { path: "/" } }]);
        return { data: { user: auth.user } };
      },
    },
  }),
}));

import { updateSession, isProtectedPath } from "@/lib/supabase/middleware";

const req = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  auth.user = null;
  auth.refresh = false;
});

describe("proxy / updateSession", () => {
  it("redirects anonymous users from protected pages to /login with redirectTo (path + query)", async () => {
    const res = await updateSession(req("/progress/new?date=2026-12-01"));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("redirectTo")).toBe("/progress/new?date=2026-12-01");
  });

  it("keeps refreshed auth cookies on redirects (regression)", async () => {
    auth.refresh = true;
    auth.user = { id: "u1" };
    const res = await updateSession(req("/login"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/dashboard");
    expect(res.headers.get("set-cookie")).toContain("sb-test-auth-token=fresh");
  });

  it("keeps refreshed cookies on pass-through responses", async () => {
    auth.refresh = true;
    auth.user = { id: "u1" };
    const res = await updateSession(req("/dashboard"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie")).toContain("sb-test-auth-token=fresh");
  });

  it.each(["/", "/login", "/signup", "/forgot-password", "/reset-password", "/auth/callback", "/auth/confirm", "/api/progress"])(
    "lets anonymous users through to public route %s",
    async (path) => {
      const res = await updateSession(req(path));
      expect(res.headers.get("location")).toBeNull();
    }
  );

  it("does not bounce signed-in users away from reset-password or auth callbacks", async () => {
    auth.user = { id: "u1" };
    for (const path of ["/reset-password", "/auth/callback?code=x"]) {
      expect((await updateSession(req(path))).headers.get("location")).toBeNull();
    }
  });

  it("matches protected prefixes exactly", () => {
    expect(isProtectedPath("/profile")).toBe(true);
    expect(isProtectedPath("/plans/abc")).toBe(true);
    expect(isProtectedPath("/profiles-public")).toBe(false);
    expect(isProtectedPath("/progressive")).toBe(false);
  });
});
