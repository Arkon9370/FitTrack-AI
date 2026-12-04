# FitTrack AI — completion plan (branch `complete-v1`)

Baseline at `33b4896` (verified 2026-12-04): `typecheck` clean, `lint` clean, 24/24 unit tests,
`build` OK. `npm audit --omit=dev`: 1 critical (next), 4 high (sharp, source-map-js, ws, zod).

Environment: no Docker and no sudo. DB tests target local Supabase when `DATABASE_URL` is set and
fall back to an embedded Postgres (PGlite) with a minimal `auth` shim otherwise. Later found that the
Supabase CLI's experimental native stack runs without Docker; it was used (in a scratch copy of the
project, repo config left on the standard stack) to run the DB suite and Playwright e2e against
real local Supabase.

## Defect verification (section 3)

| # | Defect | Verified? | Evidence |
|---|---|---|---|
| 1 | No UPDATE policy on `fitness_plans`; upsert (INSERT … ON CONFLICT DO UPDATE) needs one | Yes | schema.sql has select/insert/delete only |
| 1b | exercises/food_entries update policies lack `with check` | Partly | Missing in SQL, but Postgres reuses USING as WITH CHECK for UPDATE policies, so re-parenting was already blocked; added for consistency |
| 2a | Food-only save zeroes `calories_burned` | Yes | route sets `caloriesBurned = 0` and always writes both totals |
| 2b | Exercise-only save zeroes `calories_consumed` | Yes | same |
| 2c | Missing weight overwrites stored weight with null | Yes | upsert `weight_kg: input.weightKg ?? null` |
| 2d | Food deleted before AI call | Yes | delete precedes `analyzeNutrition` |
| 2e | Delete errors ignored; non-atomic | Yes | `await supabase.from(...).delete()` result unused |
| 3 | AI totals trusted; no count/order check | Yes | `caloriesConsumed = analysis.totalCalories`; rows from `analysis.foods` |
| 4 | Plan target from model; 1–7 days allowed | Yes | `WeeklyPlanSchema.days.min(1).max(7)`; plan_json keeps model target |
| 5 | UTC/server-local date mixing | Yes | `toISOString().slice(0,10)`, `getHours()`, `new Date("YYYY-MM-DD")` in charts |
| 6 | Calorie target can exceed 6000; minors get deficit | Yes | 350 kg/250 cm/18 y male very active → ~8935 kcal |
| 7 | Logged weight not synced to profile | Yes | no profile update in progress route |
| 8 | Stale `warning` in redirect delay; auto-redirect hides warning | Yes | closure reads pre-`setWarning` state |
| S1 | Open redirect via `redirectTo` | Yes | `router.push(searchParams.get("redirectTo"))` |
| S2 | Raw upstream error returned to client | Yes | ``AI request failed: ${message}`` → route JSON |
| S3 | No AI usage limits | Yes | — |
| S4 | Insights call Gemini every dashboard load | Yes | InsightsPanel fetches on mount, no cache |
| S5 | Prompt injection via food/exercise names; AI strings unbounded | Yes | names interpolated raw; `z.string()` no max |
| S6 | proxy redirects drop refreshed cookies; no security headers | Yes | `NextResponse.redirect` new response |
| S7 | Audit criticals/highs | Yes | see baseline |
| E1 | Default model `gemini-2.5-flash` | Yes | Shut down 2026-12-01 (Google deprecations page); now `gemini-3.5-flash-lite` |
| E2 | Legacy anon key | Yes | `NEXT_PUBLIC_SUPABASE_ANON_KEY` everywhere |

## Phase 0 — housekeeping
- [x] Dependency upgrades (next + eslint-config-next, zod, transitive fixes), re-run checks
- [x] Migrations: `supabase/migrations/0001_initial_schema.sql` = current schema; later files change it
- [x] `supabase/config.toml` for local CLI; `schema.sql` kept as a pointer

## Phase 1 — defects
- [x] 0002 RLS fixes: `fitness_plans_update_own`, `with check` on child update policies
- [x] Shared calorie bounds (code + Zod + SQL), minors: no deficit/surplus
- [x] `lib/dates.ts`: timezone-aware today/week/ranges/formatting; profile `timezone` column; reject future dates
- [x] Progress: `save_daily_log` security-invoker RPC (atomic, totals from child rows, omitted = keep,
      weight sync); route calls AI first, only for new/changed food, per-item sums, count/order check,
      partial save on AI failure; `/progress/new` pre-fills; form keeps food + offers retry
- [x] Plan: overwrite target, exactly 7 days Monday→Sunday
- [x] ProgressForm warning/redirect fix
- [x] Safe redirect helper; safe AI error messages; delimited untrusted text; bounded AI strings
- [x] `ai_usage` table + `consume_ai_quota` (atomic, users cannot write counters) → 429
- [x] `insight_cache` keyed by input fingerprint
- [x] proxy: keep cookies on redirect; public auth routes; security headers
- [x] Gemini: current model default, timeout, one retry; publishable key with anon fallback

## Phase 2 — gaps
- [x] `.env.local.example` + `.gitignore` exception; Zod env validation
- [x] `/auth/callback`, `/auth/confirm`, forgot/reset password
- [x] loading/error/global-error/not-found; Suspense around `useSearchParams`
- [x] Query error handling in server pages; fetch failure handling in clients
- [x] Day view/edit/delete; nutrition preview reused on save (server-side cache)
- [x] Neutral greeting / display name; a11y + 360px pass; `GET /api/health`

## Phase 3 — tests
- [x] `AI_PROVIDER=mock` (fail / rate-limit modes, blocked on Vercel production)
- [x] Unit + API route tests; DB tests (Supabase or PGlite); Playwright desktop + mobile; Gemini smoke script
- [x] Scripts: typecheck, lint, test, test:db, test:e2e, verify; GitHub Actions

## Phase 4 — deploy readiness
- [x] Node pin (.nvmrc, engines); `maxDuration`; DEPLOYMENT.md; post-deploy smoke script; README fixes
