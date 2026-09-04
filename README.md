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
- Log today's weight
- Log multiple exercises per day (name, sets, reps, duration, intensity)
- Log multiple food items per day (name, quantity, unit)
- One "Save Today's Progress" action that validates, calculates, and persists everything together

**Nutrition & Calorie Intelligence**
- AI-estimated calories, protein, carbs, and fat per food item, with an explicit confidence level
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

**Engineering Quality**
- Row Level Security enforced at the database level, not just in the UI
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
Postgres tables, all owned by Supabase and protected by RLS.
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
    → Zod schema validates shape and types
    → Invalid response → rejected, user sees a friendly retry message
    → Valid response → totals computed → saved with the daily log
```

The prompt explicitly instructs the model to avoid inventing false precision, to lower its confidence score when quantities are vague, and to never provide medical advice.

**Plan generation**

```
Profile + last 7-14 days of weight/workouts/food
    → lib/ai/prompts.ts builds the planning prompt
    → Gemini returns a structured weekly plan (workouts per day + meals per day)
    → Zod validates the full plan structure
    → Saved to fitness_plans (not regenerated on every visit)
    → Rendered as day-by-day cards
```

**AI abstraction**

All AI-specific code lives under `lib/ai/` (`provider.ts`, `gemini.ts`, `prompts.ts`, `schemas.ts`). The rest of the app calls a provider-agnostic interface, so swapping Gemini for another model later doesn't require touching route handlers, components, or database code.

---

## Calorie Calculation

All in `lib/calculations/calories.ts`:

- **BMI** — `weight / height²`, informational category only (never a diagnosis)
- **BMR** — Mifflin-St Jeor equation
- **TDEE** — `BMR × activity multiplier`
- **Calorie target** — TDEE adjusted for goal, clamped so the app never recommends under 1200
  kcal/day or an aggressive deficit/surplus
- **Exercise calories** — `MET × 3.5 × bodyWeightKg / 200 × durationMinutes`; if only sets/reps
  were logged, a conservative duration is estimated and the result is treated as low-confidence

---
## Screenshots

>{TO BE ADDED SOON}

---
## Installation

**Prerequisites**
- Node.js 18.18+ (Node 20 LTS recommended)
- npm (or pnpm/yarn if you prefer — adjust commands accordingly)
- A free [Supabase](https://supabase.com) account
- A free [Google AI Studio](https://aistudio.google.com) API key for Gemini

**Steps**

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/fittrack-ai.git
cd fittrack-ai

# 2. Install dependencies
npm install

# 3. Copy the environment template
cp .env.local.example .env.local
# then fill in the values (see Environment Variables below)

# 4. Set up the database
# In the Supabase dashboard: SQL Editor → run the schema + RLS policies
# from supabase/schema.sql and supabase/policies.sql

# 5. Start the dev server
npm run dev
```

Visit `http://localhost:3000`.

---

## Environment Variables

Create `.env.local` (never commit this file):

```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
GEMINI_API_KEY=your-gemini-api-key
```

- Variables prefixed `NEXT_PUBLIC_` are safe to expose to the browser (the Supabase anon key is designed for client use and is meaningless without RLS policies behind it).
- `GEMINI_API_KEY` has **no** `NEXT_PUBLIC_` prefix — it is only ever read inside server-side Route Handlers and is never sent to the browser.
- A template with empty placeholders lives in `.env.local.example`.

---

## Running Locally

```bash
npm run dev        # start the dev server at localhost:3000
npm run lint        # ESLint
npm run type-check  # tsc --noEmit
npm run test        # Vitest unit tests
npm run build        # production build
npm run start        # serve the production build locally
```
## Testing

```bash
npm run test        # Vitest — deterministic calculations + Zod schemas
npm run typecheck   # tsc --noEmit
npm run lint         # ESLint
npm run build         # production build
```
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

1. **Supabase** — create a project, run the schema and RLS policy SQL, copy the project URL and anon key.
2. **Gemini** — generate a free API key from Google AI Studio.
3. **GitHub** — push this repository (`.env.local` is git-ignored, so no secrets go up).
4. **Vercel** — import the GitHub repo, add the three environment variables from `.env.local.example` in the Vercel project settings, deploy.

Everything above fits comfortably within Supabase's, Gemini's, and Vercel's free tiers.

---

## Security

- **Authentication** is entirely delegated to Supabase Auth — no custom password storage.
- **Row Level Security** is enabled on every user-owned table; policies check `auth.uid()` against the row owner, so a user can never read or write another user's data, even if they tamper with a request.
- **Server-side validation** — every API route re-validates input with Zod, regardless of what client-side validation already did.
- **AI output is never trusted blindly** — Gemini responses are parsed and validated against a Zod schema before being stored; invalid responses are rejected rather than saved.
- **Secrets** live only in environment variables; `GEMINI_API_KEY` is never exposed to client code, and `.env.local` is git-ignored.
- **Error messages** shown to users are generic and safe; stack traces, database errors, and internal details are logged server-side only.

---

## Limitations

- AI-estimated nutrition values are approximations based on natural-language descriptions, not verified nutritional data — they should be treated as estimates, not lab measurements.
- Exercise calorie estimates use standard MET values and a simplified formula; they don't account for individual fitness level, terrain, or equipment.
- The app currently has no wearable/device integration, so all data is self-reported.
- Gemini's free tier has request-per-minute and per-day limits; heavy usage may require upgrading to a paid tier.
- Plan generation quality depends on how much history a user has logged — a brand-new account gets a more generic first plan.

---
