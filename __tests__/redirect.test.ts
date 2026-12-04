import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/redirect";

describe("safeRedirectPath (regression: open redirect via ?redirectTo=)", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/progress/2026-12-01", "/progress/2026-12-01"],
    ["/plans?x=1#top", "/plans?x=1#top"],
    ["/a/../dashboard", "/dashboard"],
    ["/%2F%2Fevil.com", "/%2F%2Fevil.com"], // stays an encoded same-origin path
  ])("allows same-origin path %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.com",
    "http://evil.com/dashboard",
    "//evil.com",
    "//evil.com/dashboard",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "\\/evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "javascript:alert(1)",
    "data:text/html,hi",
    "evil.com",
    "dashboard",
    "",
    " /dashboard",
    "/" + "a".repeat(600),
  ])("rejects %j", (input) => {
    expect(safeRedirectPath(input)).toBe("/dashboard");
  });

  it("handles null/undefined and custom fallbacks", () => {
    expect(safeRedirectPath(null)).toBe("/dashboard");
    expect(safeRedirectPath(undefined, "/onboarding")).toBe("/onboarding");
  });
});
