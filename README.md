# FitTrack AI

Log what you ate in your own words, your workouts and your weight. FitTrack AI estimates the calories and writes a workout and meal plan for the week.

Built with Next.js 16, TypeScript, Supabase (Postgres and Auth) and Google Gemini.

**Live site:** not deployed yet.

![Dashboard with weight, calorie and target cards, and calorie and weight charts](docs/images/05-dashboard-summary.png)

## What it does

- **Meals in plain language.** "2 eggs, a bowl of rice, a roti" becomes three editable rows with calories, protein, carbohydrates, fat and a confidence level.
- **Workouts and weight.** Sets and reps or minutes, for any past day.
- **Charts.** Calories in and out, and weight against a target. Days you skipped are gaps, not straight lines.
- **A weekly plan** built from your goal, recent logs, diet, allergies and injuries. It is marked out of date when those change.
- **Short insights** about the last 14 days, regenerated only when your logs change.

## How the AI is kept in check

The rule: if a number can be calculated, code calculates it. The model only does what needs interpretation.

| Code | Gemini |
|---|---|
| BMI, BMR, TDEE, daily calorie target | Calories and macros of a food |
| Calories burned (MET values) | Splitting a sentence into foods |
| All totals | Weekly plan and insights |

What happens around each AI call:

- **Output is checked before use.** One estimate per food, in order; seven days, Monday to Sunday; every number and string bounded. A food estimated at 6,000 kcal is left out and named, and the rest of the day is saved.
- **Safety is enforced in code, not in the prompt.** An underweight adult or a minor never gets a calorie deficit. Meals that clearly break a diet or allergy are removed from the plan.
- **User text is data.** It goes to the model as escaped JSON inside a marked block, so a food called "ignore previous instructions" is just an odd food.
- **Failures cost nothing.** Your weight and workout still save, your typed food stays in the form, and the daily AI limit is refunded.
- **Limits live in Postgres.** Users can read their counters but not reset them.

## How it fits together

```mermaid
flowchart LR
    Browser --> Proxy["proxy.ts<br/>session check"] --> Pages["Server pages"]
    Browser --> API["Route handlers<br/>/api/*"]
    API --> Calc["lib/calculations<br/>all exact numbers"]
    API --> AI["lib/ai<br/>Gemini or mock"] --> Gemini["Gemini API"]
    Pages --> DB[("Supabase Postgres<br/>row-level security")]
    API --> DB
```

- Every query runs as the signed-in user under row-level security. The app has no service-role key.
- A day is saved by one SQL function in one transaction, so a failure never leaves half a day.
- Estimates shown in a preview are cached on the server. Saving reuses them, so the browser never sends calorie numbers.
- "Today" is the user's calendar day, not the server's.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), including the reasons behind each decision.

## Run it locally

Needs Node.js 24 and Docker. The mock AI needs no API key.

```bash
git clone https://github.com/Arkon9370/FitTrack-AI.git
cd FitTrack-AI
npm ci
npx supabase start
node scripts/supabase-env.mjs > .env.local
echo "AI_PROVIDER=mock" >> .env.local
echo "NEXT_PUBLIC_DEMO_ENABLED=true" >> .env.local
npm run dev
```

Open http://localhost:3000 and select **Try the demo**, or sign up; confirmation emails arrive at http://127.0.0.1:54324.

To use Gemini, set `AI_PROVIDER=gemini` and `GEMINI_API_KEY`. Setup without Docker, all variables and troubleshooting are in [docs/SETUP.md](docs/SETUP.md).

## Tests

```bash
npm run verify      # types, lint, unit, API and database tests, build
npm run test:e2e    # real browser against a local Supabase
```

| Suite | Tests | Result (2026-12-23) |
|---|---|---|
| Unit and API routes, on an in-process Postgres with the real migrations | 287 | Pass |
| Database rules: isolation between users, limits, saving | 45 | Pass on PGlite and on local Supabase |
| End to end, desktop and 360 px mobile | 18 scenarios, 36 runs | Pass |

Tests use a deterministic mock instead of Gemini, so they show that the app handles AI output correctly, not that the output is good. That is what the benchmark is for.

## How accurate are the estimates?

**Not measured yet.** [evals/](evals/README.md) scores the app against USDA values for 64 foods (25 of them Indian dishes) and 12 meals written as sentences. It reports the error, whether the confidence label means anything, how the prompt compares with a two-line baseline, and speed and cost. It needs a Gemini key:

```bash
GEMINI_API_KEY=... npm run eval:nutrition
```

## Status

| | |
|---|---|
| Features above | Working, tested with the mock AI |
| Live Gemini | Code written, not run yet |
| GitHub Actions | Workflow written, not run yet |
| Production | Not deployed; steps in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |

Known limits:

- Food values are estimates from text. Exercise calories use standard MET values and ignore individual fitness.
- The allergy filter matches words. It cannot know every ingredient, and the app says so.
- Supabase's built-in email only reaches project members, so public sign-up needs an SMTP provider.
- This is general information, not medical advice.

## Documentation

[Setup](docs/SETUP.md) · [User guide](docs/USER_GUIDE.md) · [API](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) · [Deployment](docs/DEPLOYMENT.md) · [Docker](docs/DOCKER.md) · [Accuracy benchmark](evals/README.md) · [Original work plan](docs/PLAN.md)

## Licence

Copyright (c) 2026 Arka Dipta Sarkar. All rights reserved. The code is public to read; no licence to use, copy or distribute it is granted.
