# FitTrack AI

**AI-powered fitness, workout, nutrition, and calorie tracking platform built with Next.js (React + TypeScript), Supabase, and Gemini.**

**Live Site:** `[COMING SOON]`\
**Status**:**Active Development**
- core application, authentication, RLS, AI workflows and analytics implemented.
- production deployment ongoing and improving several key components.
---

## Overview

FitTrack AI lets a user log daily workouts and meals, see deterministic or AI-estimated calories/macros for food described in plain language, track weight and calorie trends over time, and generate a personalized weekly workout + meal plan. 
The core design principle: **deterministic math for anything that can be calculated exactly, and AI for anything that genuinely needs interpretation or judgment.** Thus BMI, BMR, TDEE, and exercise calories are all computed in application code. 
Gemini is only used where genuine interpretation is required i.e. reading a food description and writing a personalized plan.

---

## Features

**Account & Profile**
- Email/password signup and login via Supabase Auth
- Guided onboarding that collects age, gender, height, current/target weight, activity level, and fitness goal
- Editable profile/settings page

**Daily Logging**
- Log any past day (never a future one) in your own time zone: weight, exercises (name, sets, reps, duration, intensity) and food (name, quantity, unit)
- Re-open a day to edit it. The form is pre-filled, and saving replaces the day with exactly what the form shows
- View a day's exercises and food with calories, macros and AI confidence, or delete the day
- One atomic save: weight, exercises and food are written in a single Postgres transaction

**Nutrition & Calorie Intelligence**
- AI-estimated calories, protein, carbs, and fat per food item, with an explicit confidence level
- "Estimate nutrition" preview before saving. The save reuses the preview server-side, and only new or changed food is sent to the AI
- If the AI is down, weight and workouts still save, and the stored food stays as it was until you retry
- Deterministic MET-based exercise calorie burn
- Deterministic BMI, BMR, and TDEE
- A safety-bounded daily calorie target based on profile + goal

**Dashboard & Analytics**
- Summary cards: current weight, target weight, calories in/out, daily calorie target
- Calories-in-vs-out line chart (7 / 14 / 30 day views) via Recharts
- Weight-over-time chart with a target-weight reference line
- Sensible empty states when there isn't enough data yet

**AI-Generated Plans**
- One-click weekly fitness + meal plan generation, built from the user's actual recent history
- Plans are persisted, not regenerated on every page view
- Full plan history, browsable by week

**AI Insights**
- Short, data-grounded observations about the user's recent trends (e.g., average intake, workout frequency) — never claims not backed by logged data
- Cached per user and regenerated only when the underlying logs change

**Engineering Quality**
- Row Level Security enforced at the database level, not just in the UI
- Per-user daily AI limits enforced atomically in Postgres (users cannot reset their own counters)
- Zod validation on every server boundary, including AI output
- Clear separation between UI, business logic, calculations, and AI logic
- Fully responsive layout (desktop, tablet, mobile)

---

## Architecture

```
          USER
            |
            v
 +------------------------+
 |   Next.js Frontend     |
 |   React + TypeScript   |
 +-----------+------------+
            |
            v
 +------------------------+
 | Next.js Route Handlers |
 |   (server-side logic)  |
 +-----+--------------+---+
       |              |
       v              v
+-----------+   +-----------+
| Supabase  |   |  Gemini   |
| Postgres  |   |    LLM    |
| Auth+RLS  |   |           |
+-----------+   +-----------+
```

| Layer | Responsibility |
|---|---|
| UI (React components) | Presentation, interaction, client-side UX validation |
| Next.js Route Handlers | Auth checks, orchestration, server-side Zod validation |
| Application code (`lib/calculations`) | BMI, BMR, TDEE, MET-based calorie math — deterministic, testable |
| Supabase (Postgres + Auth + RLS) | Identity, persistence, and *enforced* data isolation |
| Gemini (`lib/ai`) | Nutrition interpretation, plan generation, insight summarization |
| Zod (`lib/validations`) | Validates every request in, and every AI response out |

>The LLM is never the source of truth for a number that can be computed exactly. It is only used where genuine interpretation is required — turning a vague food description into structured estimates, or turning a week of history into a coherent plan.

## Technology Stack

| Category | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router) | Server Components, Route Handlers, and rendering in one framework — no separate backend needed |
| Language | TypeScript | Shared types between client and server, fewer runtime surprises |
| UI | React, CSS Modules | Full control over styling without a utility framework, keeps CSS skills visible |
| Charts | Recharts | Declarative, React-native charting for the progress and weight views |
| Icons | Lucide React | Lightweight, consistent icon set |
| Validation | Zod | Single source of truth for both request validation and AI output validation |
| Auth & Database | Supabase (Postgres + Auth) | Managed Postgres with built-in auth and Row Level Security, generous free tier |
| AI | Gemini API | Free tier available, strong structured-output support |
| Hosting | Vercel | Zero-config Next.js deployment, free tier |
| Testing | Vitest | Fast, lightweight unit testing for deterministic logic |

>Everything above is available on a free tier, so the whole project can be run and hosted at zero cost.

## Database Schema
Postgres tables, all owned by Supabase and protected by RLS. The schema is defined by versioned migrations in `supabase/migrations/` (applied in filename order); `types/database.ts` mirrors them.
```
auth.users
     |
     | 1:1
     v
profiles
     |
     | 1:N
     v
daily_logs
     |
     +-------- exercises (N per daily_log)
     |
     +-------- food_entries (N per daily_log)

auth.users
     |
     | 1:N
     v
fitness_plans
```

- `profiles` — one row per user; age, gender, height, weights, activity level, goal
- `daily_logs` — one row per user per calendar day; `unique(user_id, log_date)`
- `exercises` / `food_entries` — child rows of a `daily_log`, cascade-deleted with it
- `fitness_plans` — one row per user per week; `unique(user_id, week_start)` so a week's plan is generated once and reused
- `ai_limits` / `ai_usage` — daily AI quotas per user; only the `consume_ai_quota()` function can increment counters
- `insight_cache` / `nutrition_estimates` — per-user caches for AI insights and nutrition previews
- `save_daily_log()` — `security invoker` function that saves a whole day atomically under RLS and recalculates totals from the stored rows

All tables use `uuid` primary keys, explicit foreign keys, `check` constraints on ranges/enums, and indexes on the columns used for lookups (`user_id`, `log_date`, `daily_log_id`).

---
## Authentication

```
User → Supabase Auth (email/password) → Session (JWT) → Next.js reads session
     → Protected routes redirect unauthenticated users to /login
     → Every database query runs as the authenticated user, so RLS applies automatically
```

There is no custom password handling anywhere in this codebase — Supabase Auth owns credentials, hashing, sessions, and token refresh. The app only ever reads the authenticated user's ID from the verified session; it never trusts a `user_id` sent from the client.

**Row Level Security** is enabled on every user-owned table, with `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies that all resolve to `auth.uid() = user_id` (or the equivalent join through `daily_logs`). This means even if the API layer had a bug, the database itself would refuse to return or modify another user's rows.

---

## AI Pipeline

**Food → nutrition**

```
Food descriptions ("2 eggs, 1 bowl rice")
    → Server-only route handler
    → lib/ai/prompts.ts builds a structured prompt
    → Gemini returns JSON: per-item calories/protein/carbs/fat + confidence
    → Zod validates shape, types, string lengths, and that there is one item per input, in order
    → Invalid response → rejected, user sees a friendly retry message
    → Valid response → totals summed in code from per-item values → saved atomically with the day
```

The prompt explicitly instructs the model to avoid inventing false precision, to lower its confidence score when quantities are vague, and to never provide medical advice. Food and exercise names are untrusted text, so they are JSON-encoded inside a delimited `<user_data>` block that the model is told to treat as data only.

**Plan generation**

```
Profile + last 7-14 days of weight/workouts/food
    → lib/ai/prompts.ts builds the planning prompt
    → Gemini returns a structured weekly plan (workouts per day + meals per day)
    → Zod validates the full plan: exactly 7 days, Monday → Sunday
    → The model's calorie target is overwritten with the computed one
    → Saved to fitness_plans (not regenerated on every visit)
    → Rendered as day-by-day cards
```

**AI abstraction**

All AI-specific code lives under `lib/ai/` (`provider.ts`, `gemini.ts`, `mock.ts`, `parse.ts`, `prompts.ts`, `schemas.ts`). The rest of the app calls a provider-agnostic interface, so swapping Gemini for another model later doesn't require touching route handlers, components, or database code.

- Default model: `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`). Each request times out after 25 s and transient failures are retried once.
- `AI_PROVIDER=mock` swaps in a deterministic provider for local development, CI and end-to-end tests. It is refused on Vercel production deployments.
- Upstream error text is logged on the server only. Users see a fixed, safe message.

---

## Calorie Calculation

All in `lib/calculations/calories.ts`:

- **BMI** — `weight / height²`, informational category only (never a diagnosis)
- **BMR** — Mifflin-St Jeor equation
- **TDEE** — `BMR × activity multiplier`
- **Calorie target** — TDEE adjusted for goal (−500 / +350 kcal), clamped to 1200–6000 kcal/day,
  the same range enforced by the Zod schemas and the database. Users under 18 never get a deficit or
  surplus.
- **Exercise calories** — `MET × 3.5 × bodyWeightKg / 200 × durationMinutes`; if only sets/reps
  were logged, a conservative duration is estimated and the result is treated as low-confidence

---
## Screenshots

>{TO BE ADDED SOON}

---
## Installation

**Prerequisites**
- Node.js 24 LTS (see `.nvmrc`; `nvm use`)
- npm
- Docker, for the local Supabase stack (`npx supabase start`)
- For production: a free [Supabase](https://supabase.com) project and a free [Google AI Studio](https://aistudio.google.com) API key. Local development needs neither: it uses local Supabase and the mock AI.

**Steps**

```bash
# 1. Clone the repository
git clone https://github.com/Arkon9370/FitTrack-AI.git
cd FitTrack-AI

# 2. Install dependencies
npm ci

# 3. Start local Supabase (applies supabase/migrations/ to an empty database)
npx supabase start

# 4. Create .env.local from the running stack, using the mock AI
node scripts/supabase-env.mjs > .env.local
echo "AI_PROVIDER=mock" >> .env.local
#    (or: cp .env.local.example .env.local and fill it in by hand)

# 5. Start the dev server
npm run dev
```

Visit `http://localhost:3000`. Sign-up confirmation and password-reset emails are delivered to the local Mailpit inbox at `http://127.0.0.1:54324`.

To use real Gemini locally, set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` in `.env.local`.

---

## Environment Variables

Every variable is documented in [`.env.local.example`](.env.local.example). The server validates them at startup and refuses to start, naming the missing variable.

| Variable | Where | Required | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | yes | Supabase publishable key (`sb_publishable_…`). `NEXT_PUBLIC_SUPABASE_ANON_KEY` is accepted as a legacy fallback |
| `AI_PROVIDER` | server | no | `gemini` (default) or `mock` |
| `GEMINI_API_KEY` | server | when `AI_PROVIDER=gemini` | Google AI Studio key |
| `GEMINI_MODEL` | server | no | Model override (default `gemini-3.5-flash-lite`) |

- `NEXT_PUBLIC_` values are sent to the browser. The publishable key is designed for that: every table is protected by RLS.
- `GEMINI_API_KEY` has no `NEXT_PUBLIC_` prefix. Only server-side route handlers read it.
- The app never uses the Supabase secret / service-role key.

---

## Running Locally

```bash
npm run dev         # dev server at localhost:3000
npm run build       # production build
npm run start       # serve the production build
```

## Testing

| Command | What it runs | Needs |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit` | — |
| `npm run lint` | ESLint | — |
| `npm test` | Vitest: calculations, dates/time zones, validation, AI parsing, prompts, env, redirects, proxy, and the API route handlers. Route tests run the real handlers against an in-process Postgres (PGlite) with every migration applied, so RLS and the database functions are exercised | — |
| `npm run test:db` | Migrations apply from empty; user B cannot select/insert/update/delete user A's rows in any table, including through the RPCs; quota counters cannot be reset | — (PGlite), or a local Supabase via `DATABASE_URL` |
| `npm run test:e2e` | Playwright on a desktop and a 360 px mobile viewport: sign-up + email confirmation, onboarding, logging/editing/deleting a day, the AI-failure retry flow, dashboard charts, plan generate/regenerate, profile edit, logout, protected-route redirect, password reset | Local Supabase running and its env exported (`node scripts/supabase-env.mjs`) |
| `npm run verify` | typecheck + lint + test + test:db + build | — |
| `npm run smoke:gemini` | One real Gemini call per AI function | `GEMINI_API_KEY` |
| `npm run smoke:deploy -- <url>` | Read-only checks against a deployed URL | a deployment |

Run `test:db` against local Supabase instead of PGlite:

```bash
export $(node scripts/supabase-env.mjs | xargs)   # sets DATABASE_URL and friends
npm run test:db
npx playwright install chromium                   # once
npm run test:e2e
```

The database tests refuse to run against a non-local `DATABASE_URL`. The e2e suite builds and serves the app on `:3000`; if that port is taken, set `E2E_PORT` (and add `http://localhost:<port>/**` to the Supabase redirect URLs) or point `E2E_BASE_URL` at a server you started yourself.

GitHub Actions (`.github/workflows/ci.yml`) runs all of the above on every push to `main` and on pull requests, using the mock AI and no real secrets.

---

## Deployment

```
GitHub → Vercel → Next.js
                     │
          ┌──────────┴──────────┐
          ▼                     ▼
      Supabase                Gemini
   (Postgres, Auth, RLS)
```

Step-by-step instructions are in **[DEPLOYMENT.md](DEPLOYMENT.md)**: creating the Supabase project, applying the migrations, Auth URLs and email settings (including the built-in sender's limits), the Gemini key, Vercel environment variables, verification, and rollback.

Everything fits within Supabase's, Gemini's, and Vercel's free tiers.

---

## Security

- **Authentication** is entirely delegated to Supabase Auth — no custom password storage.
- **Row Level Security** is enabled on every user-owned table; policies check `auth.uid()` against the row owner, so a user can never read or write another user's data, even if they tamper with a request.
- **Server-side validation** — every API route re-validates input with Zod, regardless of what client-side validation already did.
- **AI cost limits** — per-user daily quotas for nutrition estimates, insights and plan generation, enforced atomically in Postgres; exceeding one returns `429` with a clear message.
- **Redirects** — `?redirectTo=` and auth callback targets only accept same-origin relative paths.
- **Headers** — Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff`, strict referrer and permissions policies.
- **AI output is never trusted blindly** — Gemini responses are parsed and validated against a Zod schema before being stored; invalid responses are rejected rather than saved.
- **Secrets** live only in environment variables; `GEMINI_API_KEY` is never exposed to client code, and `.env.local` is git-ignored.
- **Error messages** shown to users are generic and safe; stack traces, database errors, and internal details are logged server-side only.

---

## Limitations

- AI-estimated nutrition values are approximations based on natural-language descriptions, not verified nutritional data — they should be treated as estimates, not lab measurements.
- Exercise calorie estimates use standard MET values and a simplified formula; they don't account for individual fitness level, terrain, or equipment.
- The app currently has no wearable/device integration, so all data is self-reported.
- Gemini's free tier has request-per-minute and per-day limits; heavy usage may require upgrading to a paid tier. The app's own per-user daily limits (`ai_limits` table) keep usage predictable.
- Supabase's built-in email sender only delivers to your own organization's members (about 2 emails/hour); configure custom SMTP before inviting other users (see DEPLOYMENT.md).
- Plan generation quality depends on how much history a user has logged — a brand-new account gets a more generic first plan.

---
