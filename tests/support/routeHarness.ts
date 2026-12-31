import { openTestDb, type TestDb } from "../db/harness";
import { fakeSupabase, type FakeSupabase } from "./fakeSupabase";
import { MockProvider, type MockMode } from "@/lib/ai/mock";
import { setAIProviderForTests } from "@/lib/ai";

/**
 * Shared state between a route test file and its vi.mock of
 * "@/lib/supabase/server" (see mockSupabaseServer below).
 */
export const routeState: {
  db: TestDb | null;
  userId: string | null;
  lastClient: FakeSupabase | null;
  anonymous: boolean;
} = { db: null, userId: null, lastClient: null, anonymous: false };

/** Body for `vi.mock("@/lib/supabase/server", () => mockSupabaseServer())`. */
export function mockSupabaseServer() {
  return {
    getAuthenticatedUser: async () =>
      routeState.userId ? { id: routeState.userId, email: `${routeState.userId}@test.local`, is_anonymous: routeState.anonymous } : null,
    createClient: async () => {
      routeState.lastClient = fakeSupabase(routeState.db!, routeState.userId);
      return routeState.lastClient;
    },
  };
}

export async function openRouteDb(): Promise<TestDb> {
  routeState.db = await openTestDb({ pglite: true });
  return routeState.db;
}

export function signInAs(userId: string | null, opts: { anonymous?: boolean } = {}) {
  routeState.userId = userId;
  routeState.anonymous = !!opts.anonymous;
}

export async function createUserWithProfile(
  db: TestDb,
  overrides: Partial<{ timezone: string; age: number; weight: number; goal: string }> = {}
): Promise<string> {
  const id = await db.createUser();
  await db.admin(
    `insert into public.profiles (user_id, age, gender, height_cm, current_weight_kg, target_weight_kg,
       activity_level, fitness_goal, timezone)
     values ($1, $2, 'female', 165, $3, 58, 'moderately_active', $4, $5)`,
    [id, overrides.age ?? 30, overrides.weight ?? 62, overrides.goal ?? "lose_weight", overrides.timezone ?? "Asia/Kolkata"]
  );
  return id;
}

let mockMode: MockMode = "ok";
export const mockAI = new MockProvider(() => mockMode);

export function useMockAI(mode: MockMode = "ok") {
  mockMode = mode;
  setAIProviderForTests(mockAI);
}

export function resetMockCalls() {
  mockAI.calls.analyzeNutrition = 0;
  mockAI.calls.describeMeal = 0;
  mockAI.calls.generateFitnessPlan = 0;
  mockAI.calls.generateInsights = 0;
}

export function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
