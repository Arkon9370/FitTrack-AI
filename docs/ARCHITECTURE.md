# FitTrack AI architecture

## Purpose

This document describes how FitTrack AI is built: its components, how data moves through them, the main design decisions and their reasons, how it is deployed, and its known limitations. It is intended for anyone maintaining or extending the code. For installation, see [SETUP.md](SETUP.md).

## Table of contents

1. [Overview](#overview)
2. [Components](#components)
3. [Request handling and authentication](#request-handling-and-authentication)
4. [Data model](#data-model)
5. [Data flows](#data-flows)
6. [AI layer](#ai-layer)
7. [Security model](#security-model)
8. [Dates and time zones](#dates-and-time-zones)
9. [Design decisions](#design-decisions)
10. [Deployment](#deployment)
11. [Testing strategy](#testing-strategy)
12. [Limitations](#limitations)
13. [Related documents](#related-documents)

## Overview

FitTrack AI is a single Next.js 16 application (App Router, React 19, TypeScript in strict mode) backed by Supabase (Postgres, Auth and Row Level Security) and the Google Gemini API.

The guiding rule is that anything that can be calculated exactly is calculated in application code, and AI is used only for interpretation: estimating nutrition from a text description, summarising trends and writing a weekly plan.

The browser talks only to the Next.js application and, for sign-in, to Supabase Auth using the publishable key. All AI calls happen on the server.

```mermaid
flowchart LR
    Browser["Browser<br/>React client components"]
    subgraph Vercel["Next.js application"]
        Proxy["proxy.ts<br/>session refresh and route protection"]
        Pages["Server pages<br/>dashboard, progress, plans, profile"]
        API["Route handlers<br/>/api/*"]
        Calc["lib/calculations<br/>BMI, BMR, TDEE, MET, totals"]
        AI["lib/ai<br/>AIProvider: Gemini or mock"]
    end
    subgraph Supabase["Supabase"]
        Auth["Auth"]
        DB[("Postgres<br/>tables, RLS, functions")]
    end
    Gemini["Google Gemini API"]

    Browser --> Proxy --> Pages
    Browser --> API
    Browser -- "sign-in, publishable key" --> Auth
    Pages --> DB
    API --> Calc
    API --> AI --> Gemini
    API --> DB
    Proxy --> Auth
```

## Components

| Layer | Location | Responsibility |
|---|---|---|
| Proxy | `proxy.ts`, `lib/supabase/middleware.ts` | Refreshes the Supabase session on each request, redirects signed-out users away from protected pages and signed-in users away from sign-in pages |
| Server pages | `app/**/page.tsx` | Render pages on the server; load data as the signed-in user |
| Client components | `components/**` | Forms, charts and interactive controls |
| Route handlers | `app/api/**/route.ts`, `app/auth/**/route.ts` | JSON API and email link handlers; authentication and validation at the boundary |
| Server helpers | `lib/server/*` | Loading a day, resolving food nutrition, quota checks, insight cache keys |
| Calculations | `lib/calculations/*` | BMI, BMR, TDEE, calorie target, MET exercise calories, nutrition totals |
| Validation | `lib/validations/schemas.ts`, `lib/env.ts` | Zod schemas for requests, AI output and environment variables |
| AI layer | `lib/ai/*` | `AIProvider` interface, Gemini and mock implementations, prompts, output parsing |
| Supabase clients | `lib/supabase/*` | Server and browser clients using the publishable key and session cookies |
| Database | `supabase/migrations/*` | Tables, constraints, Row Level Security policies and SQL functions |

## Request handling and authentication

1. Every request except static assets and `/api/health` passes through `proxy.ts`. It creates a Supabase server client, calls `auth.getUser()` to verify and, if needed, refresh the session, and copies any refreshed cookies onto the response, including redirects.
2. Protected prefixes are `/dashboard`, `/progress`, `/plans`, `/profile` and `/onboarding`. A signed-out request to one of them is redirected to `/login?redirectTo=<path>`.
3. Server pages and route handlers check the user again with `getAuthenticatedUser()`. The proxy is a convenience; Row Level Security in Postgres is the real enforcement.
4. All database access uses the user's own session. The application never holds the Supabase secret or service-role key.

Sign-up with email confirmation (the default PKCE flow):

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Supabase Auth
    participant M as Email inbox
    participant C as /auth/callback
    participant O as /onboarding

    B->>A: signUp(email, password, redirect /auth/callback?next=/onboarding)
    A->>M: Confirmation email
    M->>A: User opens the link (verify)
    A-->>B: Redirect to /auth/callback?code=...
    B->>C: GET with code (PKCE verifier cookie)
    C->>A: exchangeCodeForSession(code)
    A-->>C: Session cookies
    C-->>B: Redirect to next (same-origin only)
    B->>O: Complete profile
```

Password recovery follows the same path with `next=/reset-password`. Because the PKCE verifier is a cookie, a link only works in the browser that requested it. `/auth/confirm` supports token-hash links that work on any device; [DEPLOYMENT.md](DEPLOYMENT.md) explains how to enable them through the email templates.

## Data model

The schema is defined only by the versioned migrations in [supabase/migrations](../supabase/migrations), applied in filename order. `types/database.ts` mirrors them.

| Table | Purpose | Ownership rule |
|---|---|---|
| `profiles` | One row per user: body data, goal, time zone, display name, diet, allergies, injuries | `user_id = auth.uid()` |
| `daily_logs` | One row per user per calendar day, with totals | `user_id = auth.uid()`; unique `(user_id, log_date)` |
| `exercises` | Exercises of a day, with calculated calories and display order | Through the parent daily log |
| `food_entries` | Food of a day, with estimated calories, macronutrients, confidence and display order | Through the parent daily log |
| `fitness_plans` | One plan per user per week | `user_id = auth.uid()`; unique `(user_id, week_start)` |
| `ai_limits` | Daily limit per AI kind (nutrition, insights, plan) | Readable by signed-in users; not writable through the API |
| `ai_usage` | Per-user daily counters | Readable by the owner; writable only by `consume_ai_quota()` and `refund_ai_quota()` |
| `insight_cache` | Last insights and the hash of the input that produced them | `user_id = auth.uid()` |
| `nutrition_estimates` | Preview estimates keyed by a hash of the food description | `user_id = auth.uid()` |

Every table has Row Level Security enabled. Child rows (exercises and food) are owned through their daily log.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has"
    AUTH_USERS ||--o{ DAILY_LOGS : "logs"
    DAILY_LOGS ||--o{ EXERCISES : "contains"
    DAILY_LOGS ||--o{ FOOD_ENTRIES : "contains"
    AUTH_USERS ||--o{ FITNESS_PLANS : "has"
    AUTH_USERS ||--o{ AI_USAGE : "consumes"
    AI_LIMITS ||--o{ AI_USAGE : "limits"
    AUTH_USERS ||--o| INSIGHT_CACHE : "caches"
    AUTH_USERS ||--o{ NUTRITION_ESTIMATES : "caches"

    PROFILES {
        uuid user_id FK
        smallint age
        numeric current_weight_kg
        numeric target_weight_kg
        text activity_level
        text fitness_goal
        text timezone
        text display_name
        text dietary_preference
        text allergies
        text injuries
    }
    DAILY_LOGS {
        uuid id PK
        uuid user_id FK
        date log_date
        numeric weight_kg
        int calories_consumed
        int calories_burned
    }
    EXERCISES {
        uuid id PK
        uuid daily_log_id FK
        text exercise_name
        text intensity
        int estimated_calories
    }
    FOOD_ENTRIES {
        uuid id PK
        uuid daily_log_id FK
        text food_name
        int estimated_calories
        numeric protein_g
        text confidence
    }
    FITNESS_PLANS {
        uuid id PK
        uuid user_id FK
        date week_start
        int calorie_target
        jsonb plan_json
        text profile_key
    }
    AI_LIMITS {
        text kind PK
        int daily_limit
    }
    AI_USAGE {
        uuid user_id FK
        date usage_date
        text kind FK
        int count
        int refunded
    }
    INSIGHT_CACHE {
        uuid user_id PK
        text input_hash
        jsonb insights
    }
    NUTRITION_ESTIMATES {
        uuid user_id FK
        text description_key
        int estimated_calories
    }
```

The diagram shows the main columns only. The full schema is defined by the migrations in [supabase/migrations](../supabase/migrations).

SQL functions:

| Function | Security | Purpose |
|---|---|---|
| `save_daily_log` | Invoker (runs as the user, RLS applies) | Saves a day atomically: upserts the log, replaces exercises and food when given, recalculates totals from stored rows, synchronises the profile weight |
| `delete_daily_log` | Invoker | Deletes a day and resynchronises the profile weight |
| `consume_ai_quota` | Definer, empty `search_path` | Atomically increments the caller's counter if under the limit |
| `refund_ai_quota` | Definer, empty `search_path` | Gives back one unit after a failed AI call. The app holds no service key, so a user could call it directly; refunds are capped at one day's limit for that reason |
| `_ai_daily_limit` | Definer, not callable by users | The caller's limit; a quarter for anonymous demo accounts |
| `_sync_profile_weight`, `_user_local_date` | Invoker | Internal helpers for weight synchronisation |

Migration history:

| Migration | Change |
|---|---|
| `20261204000000_initial_schema.sql` | Original schema |
| `20261204000100_rls_policy_fixes.sql` | `fitness_plans` UPDATE policy; explicit `with check` on child updates |
| `20261204000200_calorie_target_bounds.sql` | Calorie target range 1200 to 6000 |
| `20261204000300_profile_timezone_display_name.sql` | `timezone` and `display_name` columns |
| `20261204000400_save_daily_log_rpc.sql` | `save_daily_log`, display order columns, text length checks |
| `20261204000500_ai_quotas_and_caches.sql` | AI limits, usage counters, insight and nutrition caches |
| `20261204000600_weight_sync_rules.sql` | Stricter weight synchronisation; `delete_daily_log` |
| `20261223000000_profile_needs_plan_freshness_quota_refund.sql` | Diet, allergies and injuries; plan `profile_key`; `refund_ai_quota`; lower limits for demo accounts |

## Data flows

### Saving a day

Food is resolved before anything is written. Only new or changed food is sent to the AI, and the whole day is then written in one transaction.

```mermaid
flowchart TD
    A["Form submitted<br/>weight, exercises, food"] --> B["Validate with Zod<br/>reject future dates"]
    B --> C["Calculate exercise calories<br/>(MET formula)"]
    B --> D{"Food line unchanged<br/>from the stored day?"}
    D -- "yes" --> E["Reuse stored values"]
    D -- "no" --> F{"Fresh preview<br/>estimate cached?"}
    F -- "yes" --> G["Reuse preview estimate"]
    F -- "no" --> H["Consume daily quota,<br/>call AI for these lines only"]
    H -- "success" --> I["Check item count and order"]
    H -- "failure or limit" --> J["Keep stored food unchanged"]
    E --> K["save_daily_log RPC<br/>one transaction under RLS"]
    G --> K
    I --> K
    J --> K
    C --> K
    K --> L["Totals recalculated<br/>from stored rows"]
```

```mermaid
sequenceDiagram
    participant U as Browser
    participant R as POST /api/progress
    participant S as Supabase (as the user)
    participant G as AI provider

    U->>R: Day: date, weight, exercises, food
    R->>S: Verify session, load profile and stored day
    R->>S: Look up cached preview estimates
    alt new or changed food
        R->>S: consume_ai_quota('nutrition')
        R->>G: Estimate only the new or changed items
        G-->>R: One estimate per item, in order
    end
    R->>S: save_daily_log(...) in one transaction
    S-->>R: Day with recalculated totals
    R-->>U: 200 (or 429 with a partial save if the daily limit was reached)
```

Key rules:

1. An omitted field keeps the stored value; `null` weight or an empty list removes it. The form always sends the whole day, so what the form shows is what is saved.
2. Food nutrition is resolved before any write. Unchanged lines reuse stored values; previewed lines reuse the server-side preview cache; only the remaining lines go to the AI.
3. If food cannot be estimated (AI failure, daily limit, or a database error during the quota check), `save_daily_log` is called with `p_foods = null`, so the stored food and its total stay unchanged while weight and exercises are saved.
4. An unbelievable estimate (for example 6,000 kcal for one food) drops that food only. It is named in the response, and the rest of the list is saved.
5. Totals are always recalculated in SQL from the stored rows.
6. The profile's current weight follows a logged weight only when the weight changed, it is the newest logged weight, and the day is not older than the last profile edit. Clearing or deleting the newest weight falls back to the previous one.

### Nutrition preview

`POST /api/nutrition` resolves estimates the same way (cache first, then AI with a quota check) and stores AI results in `nutrition_estimates`, keyed by a SHA-256 hash of the normalised "quantity, unit, name" text. A later save finds them by the same key, so no calorie number sent by the browser is ever trusted. Estimates older than 24 hours are not reused.

`POST /api/nutrition/describe` splits a sentence into food lines with estimates. The lines go back to the form for checking; nothing is logged. Their estimates go into the same cache, so saving the lines unchanged makes no second AI call.

### Insights

`GET /api/insights` builds the exact prompt input (last 14 days in the user's time zone, workout count, goal) and hashes it. If `insight_cache` holds the same hash, the cached insights are returned without calling the AI. Any change to the logs changes the hash. Fewer than three logged days return a message instead of calling the AI.

### Plan generation

```mermaid
sequenceDiagram
    participant B as Browser
    participant P as POST /api/fitness-plan
    participant S as Supabase (as the user)
    participant G as AI provider

    B->>P: { force }
    P->>S: Load profile, week bounds from the user time zone
    alt plan for this week still matches the profile, and not forced
        P-->>B: Saved plan (no AI call)
    else
        P->>P: Calculate calorie target (BMR, TDEE, goal, age)
        P->>S: Load 14 days of history
        P->>S: consume_ai_quota('plan')
        P->>G: Profile, target and delimited history
        G-->>P: Plan JSON
        P->>P: Validate 7 days, remove meals that break the diet or allergies, replace calorie target
        P->>S: Upsert fitness_plans (user, week_start)
        P-->>B: Plan
    end
```

A plan stores `profile_key`, a hash of the goal, activity, target weight, height, gender, adult or minor, diet, allergies and injuries. It is out of date when that hash changes or the calorie target moves by 100 kcal or more. Smaller changes, such as normal daily weight changes, do not count.

### Safety rules

These are enforced in code (`lib/calculations/calories.ts`, `lib/dietaryNeeds.ts`), not left to the model:

1. An adult with a BMI below 18.5 never gets a calorie deficit. An adult cannot set a lower target weight that is underweight.
2. Under-18s always get maintenance calories.
3. Once the target weight is reached, the target becomes maintenance.
4. Meals that clearly conflict with the diet or allergies are removed from a generated plan. This matches words, so it cannot know every ingredient; the page tells the user to check labels.

## AI layer

1. **Interface.** Route handlers call `getAIProvider()` and the `AIProvider` interface (`analyzeNutrition`, `describeMeal`, `generateFitnessPlan`, `generateInsights`). No other file imports the Gemini SDK.
2. **Providers.** `GeminiProvider` (default model `gemini-3.5-flash-lite`, overridable with `GEMINI_MODEL`) and `MockProvider` (deterministic, with failure modes for testing). The mock is refused when `VERCEL_ENV=production`.
3. **Requests.** JSON responses are requested with a response schema, a token cap, a 25-second timeout and one retry for server errors and timeouts. Rate-limit responses are not retried.
4. **Untrusted text.** Food and exercise names, meal descriptions, allergies and injuries are JSON-encoded inside a `<user_data>` block, with `<` and `>` escaped so the text cannot close the block. The prompt tells the model to treat the block as data only.
5. **Validation.** Output is parsed with Zod. Strings and numbers are bounded. Nutrition must contain exactly one item per input, in order. Plans must contain exactly seven days, Monday to Sunday. A malformed answer is rejected as a whole.
6. **Errors.** `AIProviderError` carries a fixed user-facing message and a separate `detail` that is only logged on the server. The failed call is refunded.
7. **Cost and speed.** Each call logs its duration and token counts, never its text.
8. **Accuracy.** [evals](../evals/README.md) scores estimates against USDA values and compares the prompt with a short baseline. It has not been run against Gemini yet.

## Security model

| Concern | Measure |
|---|---|
| Data isolation | Row Level Security on every table; child rows checked through the parent log; `with check` on updates |
| Privileged operations | Only the quota functions are `security definer`; they take the user from `auth.uid()` and the limit from `ai_limits`, never from parameters, and signed-out callers cannot execute them |
| Secrets | Gemini key is server-only; the browser holds only the publishable key; no secret or service-role key is used |
| Input validation | Zod on every route; database check constraints on ranges and text lengths |
| Redirects | `safeRedirectPath` accepts only same-origin relative paths (rejects `//host`, backslashes, control characters and absolute URLs) |
| Headers | Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff`, referrer and permissions policies; `x-powered-by` disabled |
| AI cost | Per-user daily limits enforced atomically in Postgres; HTTP 429 when exceeded |
| Demo accounts | Off by default. Supabase anonymous users with their own rows under RLS, a quarter of the AI limits, and Supabase's own per-IP sign-in limit |
| Password change | Supabase "secure password change" setting requires a recent sign-in |
| Error messages | Generic messages to users; details logged on the server only |

## Dates and time zones

1. A log date is a plain calendar date (`YYYY-MM-DD`). It is never converted to a local-midnight `Date`, which would shift with the runtime's offset.
2. "Today", week bounds (Monday to Sunday), chart ranges and the greeting use the user's IANA time zone stored in `profiles.timezone`, not the server's.
3. Future dates are rejected by the route (user's time zone) and by `save_daily_log` (later than UTC today plus one day).
4. Legacy zone names reported by some browsers (for example `Asia/Calcutta`) are shown and stored as current names (`Asia/Kolkata`).

## Design decisions

| Decision | Reason | Alternative not chosen |
|---|---|---|
| Calculations in code, AI only for interpretation | Exact values are reproducible and testable; AI is reserved for tasks that need interpretation (original project principle) | Asking the AI for totals or calorie targets |
| One `security invoker` SQL function for saving a day | Atomic multi-table write while RLS still applies | Multiple REST calls (not atomic) or the service-role key (bypasses RLS) |
| Quotas in Postgres with one `security definer` function | Users must not be able to reset counters; the increment must be atomic | In-memory limits (lost between serverless instances) |
| Insight cache keyed by a hash of the prompt input | Invalidates automatically on any log change without triggers | Time-based expiry (stale results or extra AI calls) |
| Preview cache in the database | Reuses preview results on save without trusting numbers from the browser | Sending estimates back from the client |
| `AIProvider` interface with a mock | Provider can be replaced; tests and CI run without network or secrets | Calling the Gemini SDK from route handlers |
| User time zone in the profile | Users in UTC+05:30 would otherwise see early-morning entries on the previous day | Server or UTC time |
| Versioned migrations only | Reproducible schema from empty; testable in CI | A single hand-run schema file |

## Deployment

1. **Topology.** Vercel runs the Next.js application (Node.js 24). Supabase hosts Postgres and Auth. Gemini is called from Vercel functions.
2. **Configuration.** Environment variables are validated at server start by `instrumentation.ts`; see [SETUP.md](SETUP.md#configuration).
3. **Function duration.** AI routes set `maxDuration = 60` seconds; each Gemini attempt is capped at 25 seconds with at most one retry.
4. **Database changes.** Apply migrations with `npx supabase db push` before deploying code that depends on them. Migrations only add or replace objects, so the running version keeps working on the newer schema.
5. **Health.** `GET /api/health` reports `ok` or `error` for the application, configuration and database without revealing configuration values.

The step-by-step procedure is in [DEPLOYMENT.md](DEPLOYMENT.md).

## Testing strategy

| Level | Tool | Database | Scope |
|---|---|---|---|
| Unit | Vitest | None | Calculations, dates, validation, AI parsing and prompts, environment, redirects, proxy |
| API route | Vitest | PGlite with all migrations, accessed through a supabase-js test double as the signed-in user | Every route handler, including RLS and SQL functions |
| Database | Vitest | PGlite, or local Supabase via `DATABASE_URL` | Migrations from empty, cross-user isolation, quotas, weight synchronisation |
| End to end | Playwright | Local Supabase stack with email inbox | Full user workflows on desktop and a 360 px mobile viewport |
| Smoke | Vitest, Node.js script | Live services | One real Gemini call per function; read-only checks of a deployed URL |

Commands are in [SETUP.md](SETUP.md#tests); results are in the [README](../README.md#tests).

## Limitations

1. Nutrition values are AI estimates from text, not verified data.
2. Exercise calories use a simplified MET formula with three intensity levels.
3. Email links in the default PKCE flow only work in the browser that requested them, unless the email templates are changed.
4. AI quotas reset at 00:00 UTC, not at the user's local midnight.
5. The insight cache keeps only the latest result per user.
6. Supabase's built-in email sender is limited to organisation members and about two emails per hour.
7. The Content-Security-Policy allows inline scripts because Next.js injects inline bootstrap scripts and no nonce setup is configured.
8. The live Gemini path and the GitHub Actions workflow have not yet been run (see the [README](../README.md#status)).

## Related documents

| Document | Purpose |
|---|---|
| [README.md](../README.md) | Overview, status and test results |
| [SETUP.md](SETUP.md) | Installation, configuration, tests and troubleshooting |
| [USER_GUIDE.md](USER_GUIDE.md) | Using the application |
| [API.md](API.md) | Endpoints |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production deployment runbook |
| [PLAN.md](PLAN.md) | Historical record of the completion work |
