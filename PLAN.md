# FitTrack AI completion plan (historical record)

## Purpose

This document records the plan used to complete FitTrack AI on the `complete-v1` branch in December 2026: the starting baseline, the verification of each reported defect, and the work items by phase. It is kept as a historical record and is not updated with later changes. For the current state of the project, see the [README](README.md#project-status).

## Table of contents

1. [Baseline](#baseline)
2. [Environment](#environment)
3. [Defect verification](#defect-verification)
4. [Work items](#work-items)
5. [Follow-up fixes after the plan](#follow-up-fixes-after-the-plan)
6. [Related documents](#related-documents)

## Baseline

Baseline at commit `33b4896`, verified on 2026-12-04:

| Check | Result |
|---|---|
| `npm run typecheck` | Clean |
| `npm run lint` | Clean |
| Unit tests | 24 of 24 passed |
| `npm run build` | Succeeded |
| `npm audit --omit=dev` | 1 critical (next), 4 high (sharp, source-map-js, ws, zod) |

## Environment

The work was done on Linux (WSL 2) without Docker and without administrator rights. Database tests were written to target a local Supabase stack when `DATABASE_URL` is set and to fall back to an in-process Postgres (PGlite) with a minimal `auth` schema otherwise. The Supabase CLI's experimental native stack was later found to run without Docker. It was used, in a separate copy of the project with the repository's configuration left on the standard stack, to run the database tests and the Playwright end-to-end tests against a real local Supabase.

## Defect verification

Each reported defect was checked against the code before it was fixed.

| ID | Defect | Verified | Evidence |
|---|---|---|---|
| 1 | No UPDATE policy on `fitness_plans`; the plan upsert (INSERT ... ON CONFLICT DO UPDATE) needs one | Yes | `schema.sql` had select, insert and delete policies only |
| 1b | `exercises` and `food_entries` update policies lacked `with check` | Partly | Missing in SQL, but Postgres reuses USING as WITH CHECK for UPDATE policies, so moving rows to another user's log was already blocked; added for consistency |
| 2a | Saving only food set `calories_burned` to zero | Yes | The route set `caloriesBurned = 0` and always wrote both totals |
| 2b | Saving only exercises set `calories_consumed` to zero | Yes | Same cause as 2a |
| 2c | Saving without a weight overwrote the stored weight with null | Yes | Upsert used `weight_kg: input.weightKg ?? null` |
| 2d | Stored food was deleted before the AI call | Yes | The delete ran before `analyzeNutrition` |
| 2e | Delete errors were ignored and the write was not atomic | Yes | Results of `supabase.from(...).delete()` were not checked |
| 3 | AI totals were trusted; item count and order were not checked | Yes | `caloriesConsumed = analysis.totalCalories`; rows came from `analysis.foods` |
| 4 | Plan calorie target came from the model; 1 to 7 days were accepted | Yes | `WeeklyPlanSchema.days.min(1).max(7)`; `plan_json` kept the model's target |
| 5 | UTC and server-local dates were mixed | Yes | `toISOString().slice(0, 10)`, `getHours()` and `new Date("YYYY-MM-DD")` in charts |
| 6 | Calorie target could exceed 6000; minors received a deficit or surplus | Yes | A 350 kg, 250 cm, 18-year-old, very active male produced about 8935 kcal |
| 7 | Logged weight was not synchronised to the profile | Yes | No profile update in the progress route |
| 8 | The redirect delay read stale `warning` state; auto-redirect hid the warning | Yes | The closure read the state from before `setWarning` |
| S1 | Open redirect through `redirectTo` | Yes | `router.push(searchParams.get("redirectTo"))` |
| S2 | Raw upstream AI error returned to the client | Yes | `AI request failed: ${message}` was passed to the route's JSON response |
| S3 | No AI usage limits | Yes | No limit existed |
| S4 | Insights called Gemini on every dashboard load | Yes | `InsightsPanel` fetched on mount with no cache |
| S5 | Prompt injection through food and exercise names; AI strings unbounded | Yes | Names were interpolated directly; `z.string()` had no maximum |
| S6 | Proxy redirects dropped refreshed cookies; no security headers | Yes | `NextResponse.redirect` created a new response |
| S7 | Critical and high audit findings | Yes | See [Baseline](#baseline) |
| E1 | Default model `gemini-2.5-flash` | Yes | Shut down on 2026-12-01 according to Google's deprecations page; replaced by `gemini-3.5-flash-lite` |
| E2 | Legacy anon key | Yes | `NEXT_PUBLIC_SUPABASE_ANON_KEY` was used everywhere |

## Work items

All items below were completed on 2026-12-04. Where the implementation differed from the plan, the "As implemented" column says so.

### Phase 0: housekeeping

| Item | Status | As implemented |
|---|---|---|
| Dependency upgrades (next and eslint-config-next, zod, transitive fixes), then re-run checks | Completed | As planned |
| Migrations: the first migration reproduces the existing schema; later migrations change it | Completed | First migration named `20261204000000_initial_schema.sql` |
| Local Supabase CLI configuration; keep `schema.sql` as a pointer | Completed | Configuration is `supabase/config.jsonc`; `schema.sql` was removed to avoid drift |

### Phase 1: defects

| Item | Status |
|---|---|
| RLS fixes: `fitness_plans_update_own` and `with check` on child update policies | Completed |
| Shared calorie bounds in code, Zod and SQL; no deficit or surplus for minors | Completed |
| `lib/dates.ts`: time-zone-aware today, weeks, ranges and formatting; profile `timezone` column; reject future dates | Completed |
| Progress: `save_daily_log` security-invoker function (atomic, totals from stored rows, omitted fields kept, weight synchronisation); AI called first and only for new or changed food; per-item sums; count and order check; partial save on AI failure; pre-filled form; typed food kept with a retry option | Completed |
| Plan: overwrite the calorie target; exactly seven days, Monday to Sunday | Completed |
| Progress form warning and redirect fix | Completed |
| Safe redirect helper; safe AI error messages; delimited untrusted text; bounded AI strings | Completed |
| `ai_usage` table and `consume_ai_quota` (atomic; users cannot write counters); HTTP 429 | Completed |
| `insight_cache` keyed by a fingerprint of the input | Completed |
| Proxy keeps cookies on redirects; public auth routes; security headers | Completed |
| Gemini: current default model, timeout and one retry; publishable key with anon fallback | Completed |

### Phase 2: gaps

| Item | Status |
|---|---|
| `.env.local.example` and `.gitignore` exception; Zod environment validation | Completed |
| `/auth/callback`, `/auth/confirm`, forgot and reset password pages | Completed |
| Loading, error, global error and not-found pages; Suspense around `useSearchParams` | Completed |
| Query error handling in server pages; network failure handling in client requests | Completed |
| Day view, edit and delete; nutrition preview reused on save through a server-side cache | Completed |
| Neutral greeting with display name; accessibility and 360 px layout review; `GET /api/health` | Completed |

### Phase 3: tests

| Item | Status |
|---|---|
| `AI_PROVIDER=mock` with failure and rate-limit modes, refused on Vercel production | Completed |
| Unit and API route tests; database tests (Supabase or PGlite); Playwright on desktop and mobile; Gemini smoke script | Completed |
| Scripts `typecheck`, `lint`, `test`, `test:db`, `test:e2e`, `verify`; GitHub Actions workflow | Completed |

### Phase 4: deployment readiness

| Item | Status |
|---|---|
| Node.js pin (`.nvmrc`, `engines`); `maxDuration`; `DEPLOYMENT.md`; post-deploy smoke script; README corrections | Completed |

## Follow-up fixes after the plan

These were found after the planned work, during a manual review in the browser and an independent code review, and fixed on 2026-12-04.

| Commit | Fix |
|---|---|
| `f5dd231` | Form fields now carry the `required` attribute; legacy time zone names such as `Asia/Calcutta` are shown as current names |
| `c3064fd` | Page content no longer touches the screen edge below about 1228 px wide |
| `f9f5c3f` | Re-saving or back-filling an old day no longer overwrites a newer profile weight; clearing or deleting the newest weight falls back to the previous one |
| `5843a79` | The date field no longer switches days on each keystroke or drops unsaved food; the weight chart always shows the target line; food estimation errors other than AI failures still save weight and exercises; preview cache keys are hashed |

## Related documents

| Document | Purpose |
|---|---|
| [README.md](README.md) | Current project status, setup and usage |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, data flow and design decisions |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production deployment runbook |
