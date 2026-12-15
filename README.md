# FitTrack AI

A web application for logging workouts, meals and body weight, with deterministic calorie calculations and AI-assisted nutrition estimates, insights and weekly plans.

## Project status

| Item | Value |
|---|---|
| Overall stage | Feature-complete, pre-deployment (not yet live) |
| Live site | Coming soon |
| Last updated | 2026-12-10 |
| Branch | `complete-v1` (not yet merged into `main`) |

Status definitions: **Completed** means verified working by automated tests and a manual run of the application. **In Progress** means implemented but not yet verified end to end. **Planned** means not started.

| Feature | Status | Notes |
|---|---|---|
| Email and password sign-up with email confirmation | Completed | Verified by end-to-end tests against a local Supabase stack. |
| Log in, log out, protected-route redirect | Completed | Verified by end-to-end and unit tests. |
| Password reset by email | Completed | Verified by an end-to-end test. |
| Onboarding and profile editing (including time zone and display name) | Completed | Verified by end-to-end and API tests. |
| Daily log: weight, exercises and food | Completed | Verified by end-to-end, API and database tests. |
| AI nutrition estimates and preview before saving | Completed | Verified with the mock AI provider. Not yet verified with live Gemini. |
| View, edit and delete a logged day | Completed | Verified by end-to-end and API tests. |
| Food estimation failure handling (retry without losing data) | Completed | Verified by end-to-end and API tests. |
| Dashboard summary cards and charts | Completed | Verified by end-to-end tests and manual review. |
| AI insights, cached until the logs change | Completed | Verified with the mock AI provider. Not yet verified with live Gemini. |
| Weekly fitness and meal plan: generate, regenerate, view | Completed | Verified with the mock AI provider. Not yet verified with live Gemini. |
| Per-user daily AI usage limits | Completed | Verified by database and API tests. |
| Per-user data isolation (Row Level Security) | Completed | Verified by database tests on PGlite and on a local Supabase stack. |
| Time-zone-aware dates | Completed | Verified by unit tests, including Asia/Kolkata around midnight. |
| Mobile layout (360 px wide) | Completed | Verified by end-to-end tests on a 360 px viewport. |
| Health endpoint and post-deploy smoke script | Completed | Verified against a local production build. |
| Continuous integration (GitHub Actions) | In Progress | Workflow is written but has not run yet, because the branch has not been pushed. |
| Live Gemini smoke test | In Progress | Script is written; it has not run because it needs an API key. |
| Production deployment (Vercel, hosted Supabase, Gemini) | Planned | Steps are in [DEPLOYMENT.md](docs/DEPLOYMENT.md). |

Counts: 16 of 19 features are Completed (84%), 2 are In Progress and 1 is Planned.

## Table of contents

1. [Overview](#overview)
2. [Key features](#key-features)
3. [Screenshots](#screenshots)
4. [Tech stack](#tech-stack)
5. [Architecture](#architecture)
6. [Project structure](#project-structure)
7. [Prerequisites](#prerequisites)
8. [Installation and setup](#installation-and-setup)
9. [Configuration](#configuration)
10. [Running the application](#running-the-application)
11. [User guide](#user-guide)
12. [API reference](#api-reference)
13. [Testing](#testing)
14. [Troubleshooting](#troubleshooting)
15. [Roadmap](#roadmap)
16. [Contributing, licence and acknowledgements](#contributing-licence-and-acknowledgements)

## Overview

### Problem

Tracking fitness usually means recording workouts, meals and weight in separate places, and estimating the calories in a meal described in everyday words ("a bowl of dal, two rotis") is tedious and imprecise.

### Solution

FitTrack AI records a day's weight, exercises and food in one form and keeps a history with charts. The application follows one design rule: **anything that can be calculated exactly is calculated in code; AI is used only where interpretation is needed.**

| Calculated in code | Interpreted by AI (Gemini) |
|---|---|
| BMI, BMR (Mifflin-St Jeor), TDEE, daily calorie target | Calories and macronutrients for a food description |
| Exercise calories (MET formula) | Short observations about recent trends |
| Daily and per-meal totals | A personalised seven-day workout and meal plan |

AI output is validated before use: item counts and order are checked, strings and numbers are bounded, totals are always summed in code, and the calorie target in a plan is replaced with the calculated value.

### Intended users

Individuals who want a simple personal log of workouts, meals and weight, with estimated nutrition and a suggested weekly plan.

### Scope

- Single-user accounts with email and password sign-in.
- One log per calendar day per user, in the user's own time zone.
- One plan per user per week (Monday to Sunday), which can be regenerated.

### Limitations

- Nutrition values are AI estimates from text descriptions, not verified nutritional data.
- Exercise calories use standard MET values and a simplified formula; they do not account for individual fitness level, terrain or equipment.
- All data is self-reported. There is no wearable or device integration.
- Gemini's free tier has per-minute and per-day request limits. The application also applies its own per-user daily limits.
- Supabase's built-in email sender only delivers to members of the Supabase organisation, at about two emails per hour. Custom SMTP is needed before inviting other users.
- The application provides general information only and is not medical advice.

## Key features

- **Accounts:** sign-up with email confirmation, log in and out, password reset by email.
- **Profile:** age, gender, height, current and target weight, activity level, fitness goal, display name and time zone.
- **Daily log:** weight, any number of exercises (sets, repetitions, duration, intensity) and food items (name, quantity, unit) for any past day.
- **Nutrition preview:** estimated calories, protein, carbohydrates and fat per food item, with a confidence level, before saving.
- **Safe saving:** a day is saved in one database transaction. If food cannot be estimated, the weight and exercises are still saved and the typed food stays in the form for a retry.
- **Day history:** view, edit or delete any logged day.
- **Dashboard:** today's totals, current and target weight, BMI, daily calorie target, calorie and weight charts (7, 14 or 30 days) and AI insights.
- **Weekly plans:** a seven-day workout and meal plan based on the profile and recent history, stored per week, with a history of past plans.
- **Usage limits:** per-user daily limits on AI requests, enforced in the database.
- **Security:** Row Level Security on every table, server-side validation, same-origin redirects only, security headers and no AI or database secrets in the browser.

## Screenshots

All screenshots were taken from the running application at 1440 x 900 using a demo account and the mock AI provider. The mobile screenshot was taken at 360 x 780.

| Screen | Image |
|---|---|
| Landing page | ![Landing page with the headline and sign-up buttons](docs/images/01-landing-page.png) |
| Dashboard | ![Dashboard with greeting, weight, calorie and target summary cards](docs/images/05-dashboard-summary.png) |
| Charts and insights | ![Dashboard charts of calories and weight with a target line, and AI insights](docs/images/06-dashboard-charts-insights.png) |
| Nutrition preview | ![Food section showing per-item calories, macronutrients, confidence and a food total](docs/images/08-nutrition-preview.png) |
| Day detail | ![Day detail page with exercise and food tables including macronutrients and confidence](docs/images/12-day-detail.png) |
| Weekly plan | ![Plan detail page with summary, reasoning and day-by-day workouts and meals](docs/images/14-plan-detail.png) |
| Mobile dashboard | ![Dashboard on a 360 pixel wide mobile screen](docs/images/17-mobile-dashboard.png) |

More screenshots appear in the [user guide](#user-guide).

## Tech stack

Versions are those resolved in `package-lock.json`. Reasons marked "Author" come from the original project documentation; the others describe the technical benefit and are not stated as the author's decision.

### Application

| Technology | Version | Used for | Why it was chosen |
|---|---|---|---|
| Next.js (App Router) | 16.5.0 | Pages, route handlers, proxy (request middleware) | Author: Server Components, Route Handlers and rendering in one framework, with no separate backend needed. |
| React | 19.2.8 | User interface | Author: listed with CSS Modules as the UI layer. |
| TypeScript | 5.9.3 | Language (strict mode) | Author: shared types between client and server, fewer runtime surprises. |
| CSS Modules | Built into Next.js | Styling | Author: full control over styling without a utility framework, keeps CSS skills visible. |
| Recharts | 3.10.1 | Calorie and weight charts | Author: declarative, React-native charting for the progress and weight views. |
| Lucide React | 1.31.0 | Icons | Author: lightweight, consistent icon set. |
| Zod | 4.6.7 | Request, environment and AI output validation | Author: single source of truth for both request validation and AI output validation. |

### Data, authentication and AI

| Technology | Version | Used for | Why it was chosen |
|---|---|---|---|
| Supabase (Postgres, Auth, Row Level Security) | Hosted service; local CLI 3.6.0 | Database, sign-in, email, per-user data isolation | Author: managed Postgres with built-in auth and Row Level Security, generous free tier. |
| `@supabase/ssr` | 0.12.4 | Session cookies in server and browser clients | Technical benefit: the Supabase-supported way to share a session between Next.js server code and the browser. |
| `@supabase/supabase-js` | 2.112.2 | Database and auth client | Technical benefit: typed client for PostgREST queries and remote procedure calls. |
| Google Gemini (`gemini-3.5-flash-lite`) | API | Nutrition estimates, insights, weekly plans | Author: free tier available, strong structured-output support. |
| `@google/genai` | 2.16.0 | Gemini SDK | Technical benefit: official SDK with JSON response schemas, timeouts and typed errors. |

### Hosting and tooling

| Technology | Version | Used for | Why it was chosen |
|---|---|---|---|
| Vercel | Hosted service | Production hosting (planned) | Author: zero-configuration Next.js deployment, free tier. |
| Node.js | 24 LTS (`.nvmrc`, `engines`) | Runtime | Technical benefit: current long-term-support release supported by all dependencies. |
| Vitest | 5.1.2 | Unit, API and database tests | Author: fast, lightweight unit testing for deterministic logic. |
| PGlite | 0.6.1 | In-process Postgres for tests | Technical benefit: runs the real migrations and Row Level Security without Docker. |
| Playwright | 1.65.2 | End-to-end browser tests | Technical benefit: drives a real browser on desktop and mobile viewports. |
| ESLint (`eslint-config-next`) | 9.39.5 (config 16.5.0) | Linting | Technical benefit: Next.js recommended rules, including Core Web Vitals. |
| GitHub Actions | Hosted service | Continuous integration | Technical benefit: runs checks on every push and pull request without extra infrastructure. |

## Architecture

A detailed description, including design decisions and limitations, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### System components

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

### Data flow when saving a day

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

### Main request sequence: saving a day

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

### Database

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

The diagram shows the main columns only. The full schema is defined by the migrations in [supabase/migrations](supabase/migrations).

## Project structure

```text
app/                     Next.js App Router
    (auth)/              Login, sign-up, forgot and reset password
    api/                 Route handlers: profile, progress, nutrition, insights, fitness-plan, health
    auth/                Email link handlers: /auth/callback and /auth/confirm
    dashboard/           Dashboard page
    onboarding/          First-time profile form
    plans/               Plan list and plan detail
    profile/             Profile and settings
    progress/            Progress history, day detail and the log form
    error.tsx, global-error.tsx, not-found.tsx
    layout.tsx, page.tsx, globals.css
components/              UI components (charts, forms, layout, plans, progress, ui)
lib/
    ai/                  AIProvider interface, Gemini and mock providers, prompts, parsing
    calculations/        BMI, BMR, TDEE, calorie target, MET and nutrition totals
    server/              Server-only helpers: day loading, food resolution, quotas, insights
    supabase/            Supabase clients and session handling for the proxy
    validations/         Zod schemas
    dates.ts             Time-zone-aware calendar dates
    env.ts               Environment variable validation
    http.ts, redirect.ts, mappers.ts
supabase/
    migrations/          Versioned SQL migrations (schema, RLS, functions)
    config.jsonc         Local Supabase CLI configuration
    seed.sql             Empty seed file for local resets
types/                   Domain types and database types
__tests__/               Unit and API route tests (Vitest)
tests/
    db/                  Database and RLS tests
    e2e/                 Playwright end-to-end tests
    smoke/               Optional live Gemini test
    support/, stubs/     Test helpers
scripts/                 supabase-env.mjs, smoke-deploy.mjs
docs/
    ARCHITECTURE.md      Components, data flow and design decisions
    DEPLOYMENT.md        Production deployment runbook
    DOCKER.md            Docker setup and operations
    PLAN.md              Historical record of the completion work
    images/              Screenshots
.github/workflows/       Continuous integration
proxy.ts                 Next.js proxy (replaces middleware in Next.js 16)
instrumentation.ts       Validates environment variables at server start
next.config.ts           Security headers
```

## Prerequisites

| Requirement | Version | Needed for |
|---|---|---|
| Node.js | 24 LTS (`.nvmrc`) | Everything |
| npm | 10 or later (lockfile version 3) | Installing dependencies |
| Git | Any recent version | Cloning the repository |
| Docker (Docker Desktop on Windows and macOS) | Any recent version | Local Supabase stack (standard method) |
| Supabase account | Free tier | Only for the hosted database or production |
| Google AI Studio API key | Free tier | Only to use real Gemini instead of the mock |
| Chromium for Playwright | Installed by `npx playwright install chromium` | Only for end-to-end tests |

## Installation and setup

### Tested platforms

| Platform | Method | Status |
|---|---|---|
| Linux: Ubuntu 26.04.1 LTS on WSL 2 | Supabase native local stack (no Docker) | Tested |
| Linux with Docker | Standard Supabase local stack | Not tested locally; used by the CI workflow, which has not run yet |
| Windows 10/11 with WSL 2 | Same as Linux, inside WSL 2 | Covered by the tested WSL 2 setup above |
| Windows without WSL | Docker Desktop | Not tested |
| macOS | Docker Desktop | Not tested |

### Common steps (all platforms)

1. Install Node.js 24. With nvm (Linux, macOS, WSL 2):

   ```bash
   nvm install 24
   nvm use 24
   ```

   On Windows without WSL, install Node.js 24 LTS from [nodejs.org](https://nodejs.org) or with `nvm-windows`.

2. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Arkon9370/FitTrack-AI.git
   cd FitTrack-AI
   npm ci
   ```

3. Choose how to run Supabase: option A (Docker), option B (no Docker, native stack) or option C (hosted project).

### Option A: local Supabase with Docker (Linux, macOS, Windows)

1. Install Docker (Docker Desktop on Windows and macOS) and start it.
2. Start Supabase. This applies every migration in `supabase/migrations` to an empty database:

   ```bash
   npx supabase start
   ```

3. Create `.env.local` from the running stack and select the mock AI:

   ```bash
   node scripts/supabase-env.mjs > .env.local
   echo "AI_PROVIDER=mock" >> .env.local
   ```

   On Windows PowerShell without WSL, use:

   ```powershell
   node scripts/supabase-env.mjs | Out-File -Encoding utf8 .env.local
   Add-Content .env.local "AI_PROVIDER=mock"
   ```

4. Continue with [Running the application](#running-the-application).

### Option B: local Supabase without Docker (Linux and WSL 2)

The Supabase CLI offers an experimental native local stack that does not need Docker. It was used for all local testing of this project. It rewrites `supabase/config.jsonc`, so use it in a separate copy of the project or do not commit the changed file.

1. In a copy of the project, enable the native stack and start it. Use the same CLI version for every command (`supabase@latest` here), because older versions cannot read the configuration written by newer ones:

   ```bash
   SUPABASE_EXPERIMENTAL_STACK=1 npx supabase@latest init --force
   npx supabase@latest start
   ```

2. Copy `supabase/migrations` and `supabase/seed.sql` from the repository into the copy, and reapply the auth settings from the repository's `supabase/config.jsonc` (site URL, redirect URLs, email confirmation, minimum password length 8, secure password change). Then apply the migrations:

   ```bash
   npx supabase@latest db reset
   ```

3. From the copy, generate the environment file and place it in the repository as `.env.local`, then add `AI_PROVIDER=mock`. The small wrapper script makes `supabase-env.mjs` use the same CLI version as `start`:

   ```bash
   printf '#!/bin/sh\nexec npx -y supabase@latest "$@"\n' > ./supabase-latest && chmod +x ./supabase-latest
   SUPABASE_BIN=./supabase-latest node /path/to/FitTrack-AI/scripts/supabase-env.mjs > /path/to/FitTrack-AI/.env.local
   echo "AI_PROVIDER=mock" >> /path/to/FitTrack-AI/.env.local
   ```

The native stack assigns its own ports; `scripts/supabase-env.mjs` reads them from `supabase status`.

### Option C: hosted Supabase project (any platform, no Docker)

Not tested locally.

1. Create a free project at [supabase.com](https://supabase.com).
2. Apply the migrations:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```

3. Copy `.env.local.example` to `.env.local` and fill in the project URL and publishable key. Set `AI_PROVIDER=mock`.
4. In the Supabase dashboard, add `http://localhost:3000/**` to **Authentication, URL Configuration, Redirect URLs**.

Use a separate project for development. Database tests must never run against a hosted project; the test harness refuses non-local database URLs.

## Configuration

All variables are documented in [.env.local.example](.env.local.example). The server validates them at start-up and stops with a message that names any missing or invalid variable.

| Name | Required | Default | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | None | Supabase project URL. Sent to the browser. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes, unless the legacy key is set | None | Supabase publishable key (`sb_publishable_...`). Safe in the browser because Row Level Security protects the data. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | None | Legacy fallback, read only if the publishable key is empty. Supabase is retiring legacy keys. |
| `AI_PROVIDER` | No | `gemini` | `gemini` or `mock`. The mock is refused on a Vercel production deployment. |
| `GEMINI_API_KEY` | Yes when `AI_PROVIDER=gemini` | None | Google AI Studio key. Server-only. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Overrides the Gemini model. |
| `AI_MOCK_MODE` | No | `ok` | Mock provider only: `ok`, `fail`, `rate_limit`, `invalid` or `timeout`, to simulate failures. |

The application never uses the Supabase secret or service-role key.

Test and tooling variables:

| Name | Used by | Description |
|---|---|---|
| `DATABASE_URL` | `npm run test:db` | Local Postgres URL. Without it, the tests use PGlite. Non-local hosts are refused. |
| `MAILPIT_URL` | `npm run test:e2e` | Local email inbox API. Default `http://127.0.0.1:54324`. |
| `E2E_PORT`, `E2E_BASE_URL`, `E2E_REUSE_SERVER` | `npm run test:e2e` | Port, external server URL, and opt-in reuse of a running server. |

Per-user daily AI limits are stored in the `ai_limits` table (nutrition 40, insights 10, plan 5) and can be changed with SQL. See [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Running the application

| Command | Purpose |
|---|---|
| `npm run dev` | Development server at `http://localhost:3000` |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |

1. Make sure Supabase is running and `.env.local` exists (see [Installation and setup](#installation-and-setup)).
2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open `http://localhost:3000`.
4. Confirmation and password-reset emails are delivered to the local inbox. With the Docker stack it is at `http://127.0.0.1:54324`; with the native stack, run `node scripts/supabase-env.mjs` to see `MAILPIT_URL`.

Expected health check result:

```bash
curl http://localhost:3000/api/health
```

```json
{
  "status": "ok",
  "checks": {
    "app": "ok",
    "config": "ok",
    "database": "ok"
  },
  "time": "2026-12-10T11:29:22.427Z"
}
```

## User guide

### 1. Create an account

1. Select **Sign up** on the landing page.
2. Enter an email address and a password of at least eight characters, then confirm the password.

   ![Sign-up form with email, password and confirm password fields](docs/images/02-sign-up-form.png)

3. Select **Sign up**.

   Expected result: a message asks you to check your email.

   ![Sign-up page showing the account created message asking to confirm by email](docs/images/03-sign-up-check-email.png)

4. Open the email and select the confirmation link in the same browser.

   Expected result: you are signed in and taken to onboarding.

### 2. Complete onboarding

1. Enter an optional display name, age, gender, height, current and target weight, activity level and fitness goal.
2. Check the time zone. It is pre-selected from the browser and decides which calendar day your logs belong to.

   ![Onboarding form with display name, body measurements, activity level, goal and time zone](docs/images/04-onboarding-profile.png)

3. Select **Complete profile**.

   Expected result: the dashboard opens.

### 3. Read the dashboard

The dashboard shows a greeting with your display name, today's calories consumed and burned, current and target weight, BMI and the calculated daily calorie target.

![Dashboard with greeting and summary cards](docs/images/05-dashboard-summary.png)

Below are the calorie and weight charts (7, 14 or 30 days) and AI insights. The weight chart shows a dashed line at the target weight.

![Calorie and weight charts with a target line, and a list of AI insights](docs/images/06-dashboard-charts-insights.png)

### 4. Log a day

1. Select **Input Your Progress**. The form opens for today; to log another past day, pick the date and press Enter.

   ![Empty log form with date, weight, workout and food sections](docs/images/07-log-day-empty-form.png)

2. Enter the weight (optional), exercises and food items.
3. Select **Estimate nutrition** to preview the AI estimates.

   Expected result: each food shows estimated calories, protein, carbohydrates, fat and a confidence level, and a food total appears.

   ![Food section with per-item estimates, confidence badges and a food total](docs/images/08-nutrition-preview.png)

4. Select **Save Progress**.

   Expected result: a confirmation appears and the dashboard opens with updated totals.

### 5. Recover from a food estimation failure

If the AI service is unavailable or the daily limit is reached, the weight and exercises are still saved and the stored food is left unchanged.

1. Read the warning at the top of the form. The food you typed is still in the form.

   ![Warning that the food list was not changed, with a Retry saving food button](docs/images/09-save-warning-retry.png)

2. Select **Retry saving food**, or correct the food and save again.

The screenshot was produced with the mock provider's failure marker; real failures show the same warning.

### 6. View, edit or delete a day

1. Select **Progress** in the navigation to see charts and recent entries.

   ![Progress page with charts and a list of recent daily entries](docs/images/11-progress-history.png)

2. Select a day to open its detail page.

   Expected result: tables of exercises and food with calories, macronutrients, confidence and totals.

   ![Day detail with exercise and food tables and totals](docs/images/12-day-detail.png)

3. Select **Edit this day**. The form opens pre-filled with the stored day.

   ![Edit form pre-filled with a saved day's weight, exercises and food estimates](docs/images/10-edit-day-prefilled.png)

4. Change or remove entries and select **Save Changes**. Removing a row and saving deletes it.
5. To delete the whole day, select **Delete day** and confirm.

### 7. Generate a weekly plan

1. Select **Plans**, then **Suggest My Fitness Plan**.

   Expected result: the plan for the current week (Monday to Sunday) opens with a summary, an explanation and day-by-day workouts and meals. The daily calorie target is the calculated value.

   ![Plan detail with summary, explanation and expandable days](docs/images/14-plan-detail.png)

2. Return to **Plans** to see the history. Select **Regenerate This Week's Plan** to replace the current week's plan.

   ![Plans list with this week's and last week's plans and the regenerate button](docs/images/13-plans-list.png)

### 8. Update the profile

1. Select **Profile**, change any field and select **Save changes**.

   ![Profile and settings form](docs/images/15-profile-settings.png)

   Expected result: the dashboard opens and reflects the changes.

### 9. Reset a forgotten password

1. On the login page, select **Forgot your password?**.
2. Enter your email address and select **Send reset link**.

   ![Reset your password form with an email field](docs/images/16-forgot-password.png)

3. Open the email, select the link, choose a new password and log in with it.

### 10. Use on a mobile phone

The layout adapts to narrow screens. The navigation moves to a second row.

![Dashboard on a 360 pixel wide screen](docs/images/17-mobile-dashboard.png)

## API reference

All endpoints except `/api/health` and the `/auth/*` handlers require a signed-in session (Supabase session cookies) and return `401` without one. Responses are JSON. Error responses have the form `{ "error": "message" }`.

| Method and path | Purpose | Request | Success response | Other statuses |
|---|---|---|---|---|
| `GET /api/profile` | Read the profile | None | `{ profile }` (or `null`) | 500 |
| `POST /api/profile` | Create the profile (onboarding) | Profile fields, optional `timezone`, `displayName` | `201 { profile }` | 400, 409 if it exists |
| `PATCH /api/profile` | Update the profile | Profile fields; omitted `timezone` keeps the stored value | `{ profile }` | 400, 404 before onboarding |
| `POST /api/progress` | Save one day | `{ logDate, weightKg?, exercises?, foods? }`; an omitted field keeps the stored value, `null` or `[]` removes it | Day with totals, `foodSaved`, `nutritionWarning` | 400 (including future dates), 429 with a partial save when the daily AI limit is reached |
| `GET /api/progress?date=YYYY-MM-DD` | Read one day | Query parameter | `{ date, dailyLog, exercises, foods, totals }` | 400 |
| `GET /api/progress?days=N` | List recent daily logs (1 to 90 days, default 30) | Query parameter | `{ dailyLogs }` | 500 |
| `DELETE /api/progress?date=YYYY-MM-DD` | Delete a day | Query parameter | `{ deleted: true, date }` | 400, 404 |
| `POST /api/nutrition` | Nutrition preview (not saved to the log) | `{ foods: [{ foodName, quantity, unit }] }` | `{ foods, totals }` | 400, 429, 502, 504 |
| `GET /api/insights` | AI insights for the last 14 days (cached) | None | `{ insights, cached }` or `{ insights: [], message }` | 429, 502 |
| `GET /api/fitness-plan` | List plans | None | `{ plans }` | 500 |
| `POST /api/fitness-plan` | Generate or return this week's plan | `{ force?: boolean }` | `{ plan, cached }` | 400, 429, 502, 504 |
| `GET /api/health` | Health check | None | `{ status: "ok", checks }` | 503 when degraded |
| `GET /auth/callback` | Exchange an email link code for a session | `code`, `next` | Redirect to `next` | Redirect to `/login?notice=...` |
| `GET /auth/confirm` | Verify an email token hash | `token_hash`, `type`, `next` | Redirect to `next` | Redirect to `/login?notice=...` |

The `next` parameter only accepts same-origin relative paths.

## Testing

| Command | What it covers | Needs |
|---|---|---|
| `npm run typecheck` | TypeScript compiler, no output files | Nothing |
| `npm run lint` | ESLint | Nothing |
| `npm test` | 188 unit and API tests: calculations, dates, validation, AI parsing and prompts, environment, redirects, proxy, and all route handlers run against PGlite with every migration applied | Nothing |
| `npm run test:db` | 39 database tests: migrations apply from empty, cross-user isolation on every table and function, quota counters cannot be reset, weight synchronisation rules | Nothing (PGlite), or a local Supabase via `DATABASE_URL` |
| `npm run test:e2e` | 12 Playwright scenarios, each on desktop and a 360 px mobile viewport | A running local Supabase and its environment |
| `npm run verify` | typecheck, lint, test, test:db and build | Nothing |
| `npm run smoke:gemini` | One live Gemini call per AI function | `GEMINI_API_KEY` |
| `npm run smoke:deploy -- <url>` | Read-only checks of a deployed site | A deployment |

Running the end-to-end tests against a local stack (the first command writes the stack's values to `.env.e2e`, which is git-ignored, and loads them only if it succeeded):

```bash
node scripts/supabase-env.mjs > .env.e2e && set -a && . ./.env.e2e && set +a
npx playwright install chromium
npm run test:e2e
```

Results from 2026-12-10 on Ubuntu 26.04.1 LTS (WSL 2), Node.js 24:

| Suite | Result |
|---|---|
| `npm run verify` from a clean environment | Passed |
| Unit and API tests | 188 of 188 passed |
| Database tests on PGlite | 39 of 39 passed |
| Database tests on a local Supabase stack | 39 of 39 passed |
| End-to-end tests (desktop and mobile) | 24 of 24 passed |
| `npm run smoke:deploy` against a local production build | 7 of 7 checks passed |
| `npm run smoke:gemini` | Not run (no API key) |
| GitHub Actions | Not run (branch not pushed) |

Excerpt of `npm run verify` output:

```text
> fittrack-ai@0.1.0 test
> vitest run
 Test Files  11 passed (11)
      Tests  188 passed (188)
> fittrack-ai@0.1.0 test:db
> vitest run -c vitest.db.config.mts
 Test Files  3 passed (3)
      Tests  39 passed (39)
> fittrack-ai@0.1.0 build
> next build
```

The GitHub Actions workflow in [.github/workflows/ci.yml](.github/workflows/ci.yml) runs the same checks on pushes to `main` and on pull requests, using the mock AI and no real secrets.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Server stops at start with `Missing environment variable ...` | `.env.local` is missing a value | Fill it in from [.env.local.example](.env.local.example) or regenerate it with `node scripts/supabase-env.mjs` |
| `supabase-env: could not read supabase status` | The local stack is not running, or the CLI version that runs `status` differs from the one that created the configuration | Start the stack. Point `SUPABASE_BIN` at an executable script that runs the same CLI version as `start`, as shown in [option B](#option-b-local-supabase-without-docker-linux-and-wsl-2) |
| `Refusing to run database tests against non-local host` | `DATABASE_URL` points to a remote database | Unset it to use PGlite, or point it to a local Supabase |
| Confirmation email does not arrive locally | Wrong inbox address | Open the inbox URL shown as `MAILPIT_URL` by `node scripts/supabase-env.mjs` |
| Email link opens `/login?notice=confirm_failed` | Link opened in a different browser, already used or expired | Open it in the same browser, or request a new one |
| End-to-end tests hit a different application | Port 3000 is used by another program | Set `E2E_PORT=3100` and add `http://localhost:3100/**` to the Supabase redirect URLs |
| "The AI service is busy right now" | Gemini rate limit | Wait a minute and retry |
| "You've used today's N AI ..." (HTTP 429) | Per-user daily limit reached | Wait until 00:00 UTC or raise the value in `ai_limits` |
| `/api/health` reports `database: error` | Supabase is stopped or unreachable | Start the local stack or check the hosted project |

Production issues are covered in [DEPLOYMENT.md](docs/DEPLOYMENT.md#troubleshooting).

## Roadmap

| Item | Status | Source |
|---|---|---|
| Deploy to Vercel with hosted Supabase and Gemini | Planned | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| First run of the GitHub Actions workflow | Planned | Workflow written, branch not pushed |
| Verify all AI features with live Gemini (`npm run smoke:gemini`) | Planned | Needs an API key |
| Configure custom SMTP for sign-up and reset emails | Planned | Required before inviting other users |
| Update the `protobufjs` dependency (moderate advisory reported by `npm audit`) | Planned | Found during the documentation audit |
| Fix button icons rendering on a separate line above the label | Planned | Found during the documentation audit; caused by the global `svg { display: block }` rule |
| Replace "Live site: coming soon" with the production URL | Planned | After deployment |

## Contributing, licence and acknowledgements

### Contributing

This is a personal project by Arka Dipta Sarkar (GitHub: [Arkon9370](https://github.com/Arkon9370)). It is not open to external contributions at this time.

### Licence

Copyright (c) 2026 Arka Dipta Sarkar. All rights reserved. No licence is granted to use, copy, modify or distribute this code. The project is not published under an open-source licence at this time.

### Acknowledgements

This project is built with open-source software and free-tier services. Thanks to the maintainers and contributors of:

| Project | Licence |
|---|---|
| [Next.js](https://nextjs.org) | MIT |
| [React](https://react.dev) | MIT |
| [TypeScript](https://www.typescriptlang.org) | Apache-2.0 |
| [Supabase](https://supabase.com) client libraries (`@supabase/supabase-js`, `@supabase/ssr`) and the Supabase CLI | MIT |
| [PostgreSQL](https://www.postgresql.org) | PostgreSQL Licence |
| [Google Gen AI SDK](https://github.com/googleapis/js-genai) (`@google/genai`) | Apache-2.0 |
| [Zod](https://zod.dev) | MIT |
| [Recharts](https://recharts.org) | MIT |
| [Lucide](https://lucide.dev) icons | ISC |
| [Vitest](https://vitest.dev) | MIT |
| [Playwright](https://playwright.dev) | Apache-2.0 |
| [PGlite](https://pglite.dev) | Apache-2.0 |
| [node-postgres](https://node-postgres.com) (`pg`) | MIT |
| [ESLint](https://eslint.org) | MIT |
| [Mailpit](https://mailpit.axllent.org) (local email testing in the Supabase stack) | MIT |
| Fonts: [Fraunces](https://fonts.google.com/specimen/Fraunces), [Inter](https://fonts.google.com/specimen/Inter), [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) via Google Fonts | SIL Open Font License 1.1 |

Hosted services: Supabase, Google AI Studio (Gemini API) and Vercel.

Other project documents: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [DEPLOYMENT.md](docs/DEPLOYMENT.md), [PLAN.md](docs/PLAN.md) (historical record of the completion work), [DOCKER.md](docs/DOCKER.md) and [.env.local.example](.env.local.example).
