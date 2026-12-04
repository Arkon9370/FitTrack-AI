# FitTrack AI — Production Deployment Runbook

Step-by-step instructions for taking FitTrack AI from this repository to a live site on **Vercel**, with **Supabase** (Postgres, Auth, RLS) and **Google Gemini**, all on free tiers.

Work through the phases in order. Every step says **where** to do it, **what** to do, and **how to check it worked**. Steps marked 👤 need your own accounts or keys. Nothing in this guide needs the Supabase secret or service-role key, so never create or paste one.

Service limits and model names were checked on 2026-12-04. If much time has passed, re-check the linked pages.

---

## Contents

0. [What you will end up with](#0-what-you-will-end-up-with)
1. [Pre-flight checks on your machine](#phase-1--pre-flight-checks-on-your-machine)
2. [Get the code onto GitHub and CI green](#phase-2--get-the-code-onto-github-and-ci-green)
3. [Create and configure Supabase](#phase-3--create-and-configure-supabase-)
4. [Create the Gemini API key](#phase-4--create-the-gemini-api-key-)
5. [Deploy on Vercel](#phase-5--deploy-on-vercel-)
6. [Connect Supabase Auth to the live URL](#phase-6--connect-supabase-auth-to-the-live-url-)
7. [Verify the live site](#phase-7--verify-the-live-site)
8. [Go-live hardening](#phase-8--go-live-hardening)
9. [Updating, rolling back and recovering](#phase-9--updating-rolling-back-and-recovering)
10. [Troubleshooting](#troubleshooting)
11. [Final checklist](#final-checklist)

---

## 0. What you will end up with

```
Browser ──► Vercel (Next.js 16, Node 24)
              │   server-only: GEMINI_API_KEY
              ├──► Supabase  (Postgres + Auth + RLS; publishable key only)
              └──► Gemini API (gemini-3.5-flash-lite)
```

| Piece | Free-tier facts that matter |
|---|---|
| Vercel Hobby | Functions may run up to 300 s (Fluid compute). The app's AI routes set `maxDuration = 60`, and each Gemini call is capped at 25 s with one retry. |
| Supabase Free | The built-in email sender only delivers to members of your Supabase organization, at about 2 emails/hour. Use custom SMTP for real users (Phase 8). Free projects can be paused after a period of inactivity (about a week). |
| Gemini Free | Requests per minute and per day are capped per Google Cloud project; see [AI Studio → Rate limit](https://aistudio.google.com/rate-limit). The app also limits each user per day (`ai_limits` table). |

You need about 45–60 minutes the first time.

---

## Phase 1 — Pre-flight checks on your machine

**1.1 Use the pinned Node version (24 LTS).**
```bash
cd FitTrack-AI
nvm install && nvm use        # reads .nvmrc → 24
node --version                # v24.x
```

**1.2 Install exactly what the lockfile says and run the full local check.**
```bash
npm ci
npm run verify                # typecheck + lint + unit/API tests + DB tests + production build
```
✅ It must finish without errors: about 188 unit/API tests, about 39 database tests, then a successful `next build`.

**1.3 Confirm there are no known vulnerabilities in production dependencies.**
```bash
npm audit --omit=dev          # expected: found 0 vulnerabilities
```

**1.4 (Recommended) Run the browser tests against a local Supabase.** Needs Docker.
```bash
npx supabase start
export $(node scripts/supabase-env.mjs | xargs)
npx playwright install chromium        # first time only
npm run test:e2e                       # desktop + 360 px mobile
npx supabase stop
```
If port 3000 is taken, set `E2E_PORT=3100` and add `http://localhost:3100/**` to `additional_redirect_urls` in `supabase/config.jsonc`.

**1.5 Make sure no secrets are tracked by git.**
```bash
git ls-files | grep -E '^\.env' # expected: only .env.local.example
```

---

## Phase 2 — Get the code onto GitHub and CI green

**2.1 Push the release branch.**
```bash
git push -u origin complete-v1
```

**2.2 Open a pull request** into `main` on GitHub (`complete-v1 → main`).

**2.3 Wait for CI.** `.github/workflows/ci.yml` runs two jobs. Neither needs any secrets.
- *Typecheck, lint, unit/API tests, build*: also runs the DB tests on an in-process Postgres and a production `npm audit`.
- *Database + end-to-end (local Supabase)*: starts Supabase in Docker, applies the migrations from empty, runs the DB tests and Playwright on desktop and mobile.

✅ Both jobs green. If the e2e job fails, download the `playwright-report` artifact from the run page.

**2.4 Merge the PR into `main`.** Vercel will deploy `main` to production.

---

## Phase 3 — Create and configure Supabase 👤

**3.1 Create the project.** Go to [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
- **Name:** `fittrack-ai`
- **Database password:** generate a strong one and save it in a password manager. You need it in step 3.3.
- **Region:** closest to your users, e.g. **South Asia (Mumbai)** for India.
- Wait until the project status is **Healthy**.

**3.2 Copy two values** from **Project Settings → API Keys** (and **Project Settings → Data API** for the URL):
- **Project URL**: `https://<project-ref>.supabase.co`
- **Publishable key**: `sb_publishable_…`

Do **not** copy the secret key (`sb_secret_…`) or the legacy `service_role` key. The app never uses them. The legacy `anon` key still works as a fallback, but Supabase is retiring it; use the publishable key.

**3.3 Apply the database migrations** from the repository root:
```bash
npx supabase login                                   # opens the browser
npx supabase link --project-ref <project-ref>        # the ref is in the dashboard URL; enter the DB password
npx supabase db push --dry-run                       # lists the 7 migrations it will apply
npx supabase db push                                 # applies them
```
The migrations, applied in filename order:

| File | What it does |
|---|---|
| `20261204000000_initial_schema.sql` | Tables, indexes, triggers, RLS policies (the original schema) |
| `20261204000100_rls_policy_fixes.sql` | Plan UPDATE policy (needed for "Regenerate"), `with check` on child updates |
| `20261204000200_calorie_target_bounds.sql` | Calorie target range 1200–6000, shared with the code |
| `20261204000300_profile_timezone_display_name.sql` | `profiles.timezone`, `profiles.display_name` |
| `20261204000400_save_daily_log_rpc.sql` | Atomic day save under RLS; display order columns |
| `20261204000500_ai_quotas_and_caches.sql` | Daily AI limits, insight cache, nutrition preview cache |
| `20261204000600_weight_sync_rules.sql` | Safer profile weight sync; `delete_daily_log` |

> **Upgrading a database that already ran the old `supabase/schema.sql`?** That file equals the first migration. Run `npx supabase migration repair --status applied 20261204000000` once, then `npx supabase db push`.

**3.4 Verify the schema** in the dashboard:
- **Table Editor:** these 9 tables exist, each showing **RLS enabled**: `profiles`, `daily_logs`, `exercises`, `food_entries`, `fitness_plans`, `ai_limits`, `ai_usage`, `insight_cache`, `nutrition_estimates`.
- **Database → Functions:** `save_daily_log`, `delete_daily_log`, `consume_ai_quota` (plus internal helpers starting with `_`).
- **SQL Editor:** `select kind, daily_limit from ai_limits;` returns `insights 10`, `nutrition 40`, `plan 5`.

**3.5 Configure email sign-in** under **Authentication → Sign In / Providers → Email**:
- **Enable Email provider:** on
- **Confirm email:** on (recommended; see 8.1 about who can receive mail)
- **Secure password change:** **on**. Changing a password then needs a recent sign-in. A password-reset link counts, so the reset flow keeps working.
- **Minimum password length:** `8` (matches the sign-up form)

Leave the URL configuration for Phase 6, once you know the Vercel URL.

---

## Phase 4 — Create the Gemini API key 👤

**4.1 Create the key.** Go to [Google AI Studio → API keys](https://aistudio.google.com/apikey) → **Create API key**. Put it in a dedicated Google Cloud project if you can, so its quota is separate. Save it in a password manager.

**4.2 Check the key and model locally**, without storing the key in any file:
```bash
GEMINI_API_KEY='paste-key-here' npm run smoke:gemini
```
✅ 3 tests pass: nutrition (one estimate per item, in order), a 7-day plan (Monday→Sunday), and insights. This uses 3 requests.

- The default model is **`gemini-3.5-flash-lite`**: stable and on the free tier. `gemini-2.5-flash` was shut down on 2026-12-01.
- To try another model: `GEMINI_MODEL=gemini-3.6-flash GEMINI_API_KEY=… npm run smoke:gemini`.

---

## Phase 5 — Deploy on Vercel 👤

**5.1 Import the repository.** Go to [vercel.com/new](https://vercel.com/new) and import the GitHub repository **FitTrack-AI**.
- **Framework preset:** Next.js (auto-detected)
- **Root directory:** `./`
- **Build / install / output settings:** leave the defaults.
- **Node.js version:** comes from `package.json` → `engines.node` (24.x). Nothing to set.

**5.2 Add environment variables** before the first deploy (expand **Environment Variables** on the import screen; later they live under **Project → Settings → Environment Variables**):

| Name | Value | Environments | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Production, Preview | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | Production, Preview | Safe in the browser; RLS protects data |
| `AI_PROVIDER` | `gemini` | Production, Preview | Never `mock` on Production: the server refuses to start |
| `GEMINI_API_KEY` | your key | Production, Preview | Mark it **Sensitive** |
| `GEMINI_MODEL` | *(leave unset)* | — | Only to override `gemini-3.5-flash-lite` |

`NEXT_PUBLIC_*` values are built into the browser bundle, so **any change needs a redeploy**. If Preview deployments should not spend your Gemini quota, set `AI_PROVIDER=mock` for **Preview only**.

**5.3 Deploy.** Click **Deploy** and wait for the build to finish. Note the production URL, e.g. `https://fittrack-ai.vercel.app`. That is your `<production-url>` below.

**5.4 (Optional) Custom domain.** **Project → Settings → Domains → Add**. Follow the DNS instructions; HTTPS is automatic. If you add one, use the custom domain as `<production-url>` in Phase 6.

---

## Phase 6 — Connect Supabase Auth to the live URL 👤

Email links (confirm sign-up, reset password) only go to URLs on this allow-list.

**6.1** In Supabase, open **Authentication → URL Configuration**:

| Field | Value |
|---|---|
| **Site URL** | `<production-url>` (no trailing slash) |
| **Redirect URLs** (add each) | `<production-url>/**` |
| | `https://*-<your-vercel-team-slug>.vercel.app/**` (preview deployments) |
| | `http://localhost:3000/**` (local development) |

Find `<your-vercel-team-slug>` in any preview URL: `https://fittrack-ai-git-branch-<slug>.vercel.app`. `*` matches within one part of the host name and `**` matches any path.

**6.2 (Recommended) Make email links work on any device.** With the default templates, a link only works in the **same browser** that signed up or requested the reset (PKCE). To make it work anywhere, edit **Authentication → Emails → Templates**:

- **Confirm signup**: set the link to
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
- **Reset password**: set the link to
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`

The app supports both styles: `/auth/callback` for the default links and `/auth/confirm` for these.

---

## Phase 7 — Verify the live site

**7.1 Automated smoke test** (read-only; needs no login):
```bash
npm run smoke:deploy -- <production-url>
```
✅ `All smoke checks passed.` It covers health, the landing page, security headers, the redirect from protected pages to `/login`, `401` from the APIs, and no secrets in the HTML.

**7.2 Health endpoint:** open `<production-url>/api/health`.
✅ `{"status":"ok","checks":{"app":"ok","config":"ok","database":"ok"}}`.
A `503` with `"config":"error"` means an environment variable is missing or invalid. `"database":"error"` means Supabase is unreachable or paused.

**7.3 Manual walkthrough** in a private window:
1. **Sign up** with an email address of a member of your Supabase organization (until custom SMTP is set up, 8.1). → "Check your email".
2. Click the email link → you land on **onboarding**. Fill it in (the time zone is pre-selected from your browser).
3. **Dashboard** greets you by display name.
4. **Input Your Progress** → add weight, an exercise and two foods → **Estimate nutrition** (real Gemini numbers appear with confidence) → **Save**.
5. Open **Progress** → the day → check the macros, then **Edit this day** (pre-filled) → remove one food → save.
6. **Plans** → **Suggest My Fitness Plan** → 7 days, Monday–Sunday → back → **Regenerate This Week's Plan** works.
7. **Profile** → change the target weight → saved.
8. **Log out** → visiting `/dashboard` sends you to `/login`.
9. **Forgot your password?** → the email link → set a new password → log in with it.

**7.4 Check the logs.** Vercel → **Project → Logs**: no `500`s or `[progress]`/`[nutrition]` errors during the walkthrough.

---

## Phase 8 — Go-live hardening

**8.1 Set up custom SMTP before inviting anyone else** (required). The built-in sender fails for non-members with *"Email address not authorized"*.
1. Create a free account with an email provider (e.g. Resend or Brevo) and verify a sending domain.
2. Supabase → **Authentication → Emails → SMTP Settings** → enable, then enter the host, port, user, password and sender address.
3. **Authentication → Rate Limits:** the email limit becomes 30/hour by default; raise it if needed.
4. Repeat step 7.3.1 with an outside address.

If you can't set up SMTP yet, you can temporarily turn **Confirm email** off (sign-up then logs users straight in). Password-reset emails still need a working sender.

**8.2 Uptime monitoring.** Point a free monitor (e.g. UptimeRobot, Better Stack) at `<production-url>/api/health`, every 5 minutes. This also keeps the free Supabase project from pausing for inactivity.

**8.3 Tune the per-user AI limits** if needed, in the Supabase SQL editor:
```sql
update public.ai_limits set daily_limit = 20 where kind = 'nutrition';
```
Limits apply to each user per day and reset at 00:00 UTC. Users can see their own counters but cannot change them.

**8.4 Mark the README live.** Replace `**Live Site:** [COMING SOON]` with your URL and commit.

**8.5 Watch the Gemini usage** in AI Studio for the first days. If the free tier's limits are reached, users see "The AI service is busy right now". Their weight and workouts still save.

---

## Phase 9 — Updating, rolling back and recovering

**Deploying changes.** Open a PR, let CI pass, merge to `main`, and Vercel deploys. If the change adds a migration, apply it **before** merging:
```bash
npx supabase db push --dry-run && npx supabase db push
```
Migrations only add things, so the currently live app keeps working on the newer schema.

**Rolling back the app (instant).** Vercel → **Deployments** → the last good deployment → **⋯ → Promote to Production**. Then `git revert` the bad commit so `main` matches.

**Rolling back the database.** Never hand-edit production to "undo" a migration. Write a new migration that corrects it, test it locally with `npx supabase db reset`, then `db push`.

**Restoring data.** Supabase → **Database → Backups** (daily on the free tier). A restore replaces the whole database.

**Rotating a leaked key:**
- **Gemini:** delete the key in AI Studio and create a new one. Update `GEMINI_API_KEY` in Vercel and redeploy.
- **Supabase publishable key:** create a new one under API Keys, update Vercel, redeploy, then revoke the old key.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Build fails on Vercel | Wrong Node version or a lockfile mismatch | Make sure `package-lock.json` is committed; Vercel uses Node 24 from `engines` |
| Every page shows the error screen; Vercel logs say `Missing environment variable …` | Env var not set for that environment | Add it (5.2) and **redeploy** |
| Logs say `AI_PROVIDER=mock is not allowed on a Vercel production deployment` | `AI_PROVIDER=mock` set on Production | Set it to `gemini` |
| Sign-up email never arrives | Built-in sender: the address isn't an org member, or the hourly limit was hit | Use an org member's address, or set up SMTP (8.1) |
| Email link opens `/login?notice=confirm_failed` | Link opened in a different browser (PKCE), already used, or expired | Use the same browser, or switch templates to `/auth/confirm` (6.2) |
| Email link goes to the Site URL instead of the app page | Deployment URL missing from **Redirect URLs** | Add `<url>/**` (6.1) |
| "Failed to update your password" on reset | Session too old with Secure password change on | Request a fresh reset link |
| "The AI service is busy right now" | Gemini free-tier rate limit | Wait a minute; check usage in AI Studio |
| "You've used today's N AI …" (429) | The app's per-user daily limit | Expected; raise `ai_limits` if appropriate (8.3) |
| `/api/health` → `database: error` | Supabase paused (free tier inactivity) or down | Dashboard → **Restore project**; add the uptime monitor (8.2) |
| "Regenerate This Week's Plan" fails | Migrations not applied | Run `npx supabase db push` (3.3) |

---

## Final checklist

- [ ] `npm run verify` passes locally on Node 24; `npm audit --omit=dev` is clean
- [ ] PR merged to `main` with both CI jobs green
- [ ] Supabase project created; 7 migrations pushed; 9 tables with RLS enabled
- [ ] Email provider on, Confirm email on, Secure password change on, minimum password length 8
- [ ] Gemini key created; `npm run smoke:gemini` passed
- [ ] Vercel project imported; 4 env vars set (Production + Preview); deployed
- [ ] Supabase Site URL and Redirect URLs set for production, previews and localhost
- [ ] (Recommended) Email templates point to `/auth/confirm`
- [ ] `npm run smoke:deploy -- <production-url>` passed; `/api/health` is `ok`
- [ ] Manual walkthrough (7.3) done, including password reset
- [ ] Custom SMTP configured before inviting non-members
- [ ] Uptime monitor on `/api/health`
- [ ] README "Live Site" updated
