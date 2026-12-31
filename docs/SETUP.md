# Set up FitTrack AI

How to install, configure, run and test the application on your own machine. For production, see [DEPLOYMENT.md](DEPLOYMENT.md); to run the app in a container, see [DOCKER.md](DOCKER.md).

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

## Install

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

4. Continue with [Running the application](#run-the-application).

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

All variables are documented in [.env.local.example](../.env.local.example). The server validates them at start-up and stops with a message that names any missing or invalid variable.

| Name | Required | Default | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | None | Supabase project URL. Sent to the browser. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes, unless the legacy key is set | None | Supabase publishable key (`sb_publishable_...`). Safe in the browser because Row Level Security protects the data. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | None | Legacy fallback, read only if the publishable key is empty. Supabase is retiring legacy keys. |
| `NEXT_PUBLIC_DEMO_ENABLED` | No | Off | `true` shows "Try the demo", which opens a throwaway anonymous account with sample data. Anonymous sign-ins must also be enabled in Supabase. Read at build time. |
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

Per-user daily AI limits are stored in the `ai_limits` table (nutrition 40, insights 10, plan 5) and can be changed with SQL. Anonymous demo accounts get a quarter of each. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Run the application

| Command | Purpose |
|---|---|
| `npm run dev` | Development server at `http://localhost:3000` |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |

1. Make sure Supabase is running and `.env.local` exists (see [Installation and setup](#install)).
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

## Tests

| Command | Needs |
|---|---|
| `npm run verify` (typecheck, lint, unit and API tests, database tests, build) | Nothing |
| `npm run test:db` | Nothing (PGlite), or a local Supabase through `DATABASE_URL` |
| `npm run test:e2e` | A running local Supabase and its environment |
| `npm run smoke:deploy -- <url>` | A running copy of the app |
| `npm run smoke:gemini` | `GEMINI_API_KEY` |
| `npm run eval:nutrition` | `GEMINI_API_KEY`; see [evals/README.md](../evals/README.md) |

End-to-end tests against a local stack. The first command writes the stack's values to `.env.e2e`, which is git-ignored:

```bash
node scripts/supabase-env.mjs > .env.e2e && set -a && . ./.env.e2e && set +a
npx playwright install chromium
npm run test:e2e
```

The tests build the app with the demo enabled. If you point them at your own server with `E2E_BASE_URL`, build it with `NEXT_PUBLIC_DEMO_ENABLED=true`.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Server stops at start with `Missing environment variable ...` | `.env.local` is missing a value | Fill it in from [.env.local.example](../.env.local.example) or regenerate it with `node scripts/supabase-env.mjs` |
| `supabase-env: could not read supabase status` | The local stack is not running, or the CLI version that runs `status` differs from the one that created the configuration | Start the stack. Point `SUPABASE_BIN` at an executable script that runs the same CLI version as `start`, as shown in [option B](#option-b-local-supabase-without-docker-linux-and-wsl-2) |
| `Refusing to run database tests against non-local host` | `DATABASE_URL` points to a remote database | Unset it to use PGlite, or point it to a local Supabase |
| Confirmation email does not arrive locally | Wrong inbox address | Open the inbox URL shown as `MAILPIT_URL` by `node scripts/supabase-env.mjs` |
| Email link opens `/login?notice=confirm_failed` | Link opened in a different browser, already used or expired | Open it in the same browser, or request a new one |
| End-to-end tests hit a different application | Port 3000 is used by another program | Set `E2E_PORT=3100` and add `http://localhost:3100/**` to the Supabase redirect URLs |
| "The AI service is busy right now" | Gemini rate limit | Wait a minute and retry |
| "You've used today's N AI ..." (HTTP 429) | Per-user daily limit reached | Wait until 00:00 UTC or raise the value in `ai_limits` |
| `/api/health` reports `database: error` | Supabase is stopped or unreachable | Start the local stack or check the hosted project |

Production issues are covered in [DEPLOYMENT.md](DEPLOYMENT.md#troubleshooting).
