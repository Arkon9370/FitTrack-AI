import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => (await import("../../tests/support/routeHarness")).mockSupabaseServer());

import { GET, PATCH, POST } from "@/app/api/profile/route";
import type { TestDb } from "../../tests/db/harness";
import { jsonRequest, openRouteDb, signInAs } from "../../tests/support/routeHarness";

let db: TestDb;
const valid = {
  age: 28, gender: "female", heightCm: 165, currentWeightKg: 62, targetWeightKg: 58,
  activityLevel: "moderately_active", fitnessGoal: "lose_weight",
};

beforeAll(async () => {
  db = await openRouteDb();
}, 120_000);
afterAll(() => db?.close());
beforeEach(async () => signInAs(await db.createUser()));

describe("/api/profile", () => {
  it("401 without a session", async () => {
    signInAs(null);
    expect((await GET()).status).toBe(401);
    expect((await POST(jsonRequest("/api/profile", "POST", valid))).status).toBe(401);
  });

  it("creates a profile with time zone and display name", async () => {
    const res = await POST(jsonRequest("/api/profile", "POST", { ...valid, timezone: "Asia/Kolkata", displayName: "Arka" }));
    expect(res.status).toBe(201);
    expect((await res.json()).profile).toMatchObject({ timezone: "Asia/Kolkata", displayName: "Arka" });
  });

  it("defaults the time zone to UTC and returns 409 on a duplicate", async () => {
    expect((await (await POST(jsonRequest("/api/profile", "POST", valid))).json()).profile.timezone).toBe("UTC");
    expect((await POST(jsonRequest("/api/profile", "POST", valid))).status).toBe(409);
  });

  it("rejects invalid data and invalid zones", async () => {
    expect((await POST(jsonRequest("/api/profile", "POST", { ...valid, age: 5 }))).status).toBe(400);
    expect((await POST(jsonRequest("/api/profile", "POST", { ...valid, timezone: "Nowhere/Land" }))).status).toBe(400);
  });

  it("PATCH keeps the stored zone when omitted and clears the display name with an empty string", async () => {
    await POST(jsonRequest("/api/profile", "POST", { ...valid, timezone: "Asia/Kolkata", displayName: "Arka" }));
    const res = await PATCH(jsonRequest("/api/profile", "PATCH", { ...valid, targetWeightKg: 55, displayName: "" }));
    expect((await res.json()).profile).toMatchObject({ timezone: "Asia/Kolkata", displayName: null, targetWeightKg: 55 });
  });

  it("stores diet, allergies and injuries; omitted keeps them, empty clears them", async () => {
    await POST(jsonRequest("/api/profile", "POST", { ...valid, dietaryPreference: "vegan", allergies: " peanuts ", injuries: "sore knee" }));
    const kept = await PATCH(jsonRequest("/api/profile", "PATCH", valid));
    expect((await kept.json()).profile).toMatchObject({ dietaryPreference: "vegan", allergies: "peanuts", injuries: "sore knee" });
    const cleared = await PATCH(jsonRequest("/api/profile", "PATCH", { ...valid, dietaryPreference: "none", allergies: "", injuries: "" }));
    expect((await cleared.json()).profile).toMatchObject({ dietaryPreference: "none", allergies: null, injuries: null });
    expect((await PATCH(jsonRequest("/api/profile", "PATCH", { ...valid, dietaryPreference: "carnivore" }))).status).toBe(400);
  });

  it("refuses an underweight target (regression: BMI 14.7 aiming for 30 kg was accepted)", async () => {
    const res = await POST(jsonRequest("/api/profile", "POST", { ...valid, currentWeightKg: 40, targetWeightKg: 30 }));
    expect(res.status).toBe(400);
    expect((await res.json()).issues[0].message).toMatch(/underweight for your height/);
  });

  it("PATCH 404 before onboarding", async () => {
    expect((await PATCH(jsonRequest("/api/profile", "PATCH", valid))).status).toBe(404);
  });

  it("ignores a client-supplied user_id", async () => {
    const other = await db.createUser();
    const res = await POST(jsonRequest("/api/profile", "POST", { ...valid, user_id: other, userId: other }));
    expect(res.status).toBe(201);
    const { rows } = await db.admin("select 1 from public.profiles where user_id = $1", [other]);
    expect(rows).toHaveLength(0);
  });
});
