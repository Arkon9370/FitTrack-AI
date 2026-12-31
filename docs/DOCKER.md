# Run FitTrack AI with Docker

FitTrack AI runs on CPU and uses Supabase for authentication and Postgres. Gemini requests go to Google's API. The built-in `mock` provider runs without a Gemini key and is suited to local testing. The project has no datasets, model weights, or GPU setup to download.

## Prerequisites

- Docker Engine with BuildKit and the `docker compose` plugin, or Docker Desktop. The app image uses Node 24.23.0 and npm 10.9.11 for the build.
- A hosted Supabase project reachable from the browser and the container, or a local Supabase stack. The local option also needs Node 24 on the host to run the pinned Supabase CLI and its configuration helper.
- Local Supabase uses host networking on Linux Docker Engine, including WSL 2. On Docker Desktop 4.34 or newer, enable **Host networking** in **Settings → Resources → Network**. The hosted Supabase setup uses the default bridge network.

## Configure Supabase

### Hosted Supabase

Use a Supabase project with the migrations under [`supabase/migrations`](../supabase/migrations) applied. For a fresh project, follow the Supabase setup and email configuration in [DEPLOYMENT.md](DEPLOYMENT.md). Add `http://localhost:3000/**` to the Auth redirect allowlist. Use your chosen port in the allowlist if you set `APP_PORT`.

For a fresh checkout, copy `.env.local.example` to `.env.local`. Fill in the project URL and **publishable** key. Select `AI_PROVIDER=gemini` and supply a Gemini API key, or keep `AI_PROVIDER=mock` for testing. If `.env.local` already exists, edit the needed values there.

```bash
docker compose --env-file .env.local up -d --build --wait
```

### Local Supabase

Start Supabase from the repo root. This uses the existing local configuration and applies migrations to a fresh database. The exclusions keep the stack to Postgres, Auth, PostgREST, Kong, and Mailpit. The full CLI stack can be started by omitting `-x` if you also need features such as Studio.

```bash
npx --yes supabase@3.6.0 start \
  -x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
```

For a fresh checkout without an existing `.env.local`, generate the app settings from that stack. Otherwise, update the two public Supabase settings in your existing file and use `AI_PROVIDER=mock` for a local test run.

```bash
npx --yes --package=supabase@3.6.0 -- node scripts/supabase-env.mjs |
  grep '^NEXT_PUBLIC_SUPABASE_' > .env.local &&
  printf '\nAI_PROVIDER=mock\n' >> .env.local

docker compose --env-file .env.local -f compose.yaml -f compose.local.yaml up -d --build --wait
```

Open `http://localhost:3000`. Local Auth is configured for that origin, and Mailpit shows confirmation and password reset emails at `http://127.0.0.1:54324`. If you change the app port, add the matching origin to the local Supabase Auth redirect configuration before starting Supabase.

## Environment variables

| Name | When read | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Build and runtime | Supabase API URL. Use the hosted HTTPS URL or `http://127.0.0.1:54321` with the local override. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build and runtime | Browser-safe publishable key. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Build and runtime | Legacy browser-safe key used when the publishable key is empty. |
| `NEXT_PUBLIC_DEMO_ENABLED` | Build and runtime | `true` shows "Try the demo". Needs anonymous sign-ins enabled in Supabase. |
| `AI_PROVIDER` | Runtime | `gemini` by default. Set `mock` for deterministic local responses. |
| `GEMINI_API_KEY` | Runtime | Required for `gemini`. Keep it in the ignored environment file or inject it through your deployment environment. |
| `GEMINI_MODEL` | Runtime | Optional model override. The app defaults to `gemini-3.5-flash-lite`. |
| `AI_MOCK_MODE` | Runtime | Optional mock behavior. Values are `ok`, `fail`, `rate_limit`, `invalid`, and `timeout`. |
| `APP_PORT` | Compose | App port on localhost. Defaults to `3000`. |

Changing either public Supabase setting requires a rebuild. Next.js embeds them in the browser bundle, and the configured URL also controls the Content Security Policy. Use the Supabase publishable or legacy anon key here. Keep the Supabase secret and service-role keys out of the app configuration.

## Data and image storage

Accounts, profiles, progress logs, nutrition estimates, and plans are stored in Supabase. Hosted Supabase manages its own storage. The local CLI creates Docker volumes associated with the `project_id` in `supabase/config.jsonc`. Keep the same project ID and volumes when restarting. Use a separate checkout or configuration with a distinct project ID and unused ports for an isolated local database.

The app has no persistent volume. Its `.next/cache` can be rebuilt, and app logs are available through Compose. Docker's build context excludes environment files, the local Supabase directory, host dependencies, and generated outputs.

The verified Linux `amd64` app image reported **1.13 GB of disk usage** and **239 MB of compressed content** in Docker Engine 29.10.1. Budget about **290 MB of downloads** for a cold app build, including the 63 MB Alpine base and npm packages. Docker keeps intermediate layers and the npm cache for later builds.

The five running Supabase services account for about 449 MB of compressed image layers. During first-time database initialization, Supabase CLI 3.6.0 also pulls the Realtime and Storage images even with those services excluded. Budget about **807 MB of downloads** and **3.7 GB** of reported image disk usage before database data. Hosted Supabase avoids those local pulls.

## Build, inspect, and stop

Run these from the repo root. Insert `-f compose.yaml -f compose.local.yaml` after `--env-file .env.local` for the local stack.

```bash
docker compose --env-file .env.local build
docker compose --env-file .env.local up -d --wait
docker compose --env-file .env.local ps
docker compose --env-file .env.local logs -f app
curl -fsS http://localhost:3000/api/health
docker compose --env-file .env.local restart app
docker compose --env-file .env.local stop
```

`stop` stops the app container and retains it so it can be started again. The local Supabase stack is managed separately by its CLI. For a routine local pause, use `npx --yes supabase@3.6.0 stop` to retain its data. Avoid database resets or volume removal when you need to keep the current local records.

## Troubleshooting

- **App is unhealthy or reports a database error.** Check that Supabase is running, its migrations were applied, and the API URL and key belong to the same project. Check `docker compose logs app` and `/api/health`.
- **Sign-in fails just after restarting only local Postgres.** Auth can reuse connections closed by the database restart. Once Postgres is healthy, run `docker restart supabase_auth_fittrack-ai supabase_rest_fittrack-ai` to reopen connections. Substitute your local project ID if you changed it.
- **Local Supabase works in the browser but the app is unhealthy.** Start Compose with both YAML files. The local override lets the container reach the CLI API through the same loopback address the browser uses.
- **Confirmation or reset links fail.** Open the app with `localhost` and the configured port, and verify the redirect allowlist uses that origin. Open a new confirmation link in the same browser that initiated signup.
- **A public Supabase setting changed.** Run `up -d --build --wait` with the intended environment file and Compose files to rebuild and recreate the app.
- **The app reports a missing Gemini API key.** Set the runtime key or select `AI_PROVIDER=mock`, then recreate the app with `up -d --wait`.
- **A port is occupied.** Use `APP_PORT` for the app and update the Auth redirect allowlist accordingly. The local stack needs its own free API, Postgres, and Mailpit ports.
