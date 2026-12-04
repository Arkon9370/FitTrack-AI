# Deploying FitTrack AI (Vercel + Supabase + Gemini, free tiers)

Everything here fits the free tiers of all three services. Steps marked **(you)** need your own
accounts, keys or dashboard access.

Facts below were checked on 2026-12-04. Re-check the linked pages if much time has passed.

---

## 0. Prerequisites

- Node.js 24 LTS (`.nvmrc`); `nvm use` picks it up.
- The repository pushed to GitHub.
- Accounts **(you)**: [Supabase](https://supabase.com), [Google AI Studio](https://aistudio.google.com), [Vercel](https://vercel.com).

Before deploying, `npm ci && npm run verify` must pass locally.

---

## 1. Create the Supabase project (you)

1. Supabase dashboard → **New project**. Choose a region close to your users (e.g. Mumbai `ap-south-1` for India) and save the database password in a password manager.
2. Wait until the project is healthy.
3. **Project Settings → API Keys**: copy the **Project URL** and the **Publishable key** (`sb_publishable_…`).
   - Never copy the **secret** key (`sb_secret_…`) or the legacy `service_role` key into this app. Nothing in the code uses them.
   - Supabase is deprecating the legacy `anon` key. The app reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` first and only falls back to `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## 2. Apply the database migrations

All schema, RLS policies and functions live in `supabase/migrations/`, applied in filename order. Run them only with the CLI (no global install needed):

```bash
npx supabase login                                  # opens a browser (you)
npx supabase link --project-ref <your-project-ref>  # ref is in the dashboard URL; asks for the DB password
npx supabase db push --dry-run                      # review what will run
npx supabase db push                                # apply
```

Verify in **Table Editor**:

- these tables exist, each with RLS **enabled**: `profiles`, `daily_logs`, `exercises`, `food_entries`, `fitness_plans`, `ai_limits`, `ai_usage`, `insight_cache`, `nutrition_estimates`;
- **Database → Functions** lists `save_daily_log` and `consume_ai_quota`.

> **Migrating a database that already ran the old `supabase/schema.sql`?** That file is
> identical to the first migration. Mark it as applied, then push the rest:
> `npx supabase migration repair --status applied 20261204000000` and then `npx supabase db push`.

**AI limits:** per-user daily limits are rows in `ai_limits`: nutrition 40, insights 10, plan 5. Change them in the SQL editor, e.g.
`update public.ai_limits set daily_limit = 20 where kind = 'nutrition';`.
Counters reset at 00:00 UTC. Users can read their own counters but cannot change them.

## 3. Configure Supabase Auth (you)

**Authentication → URL Configuration**

| Setting | Value |
|---|---|
| Site URL | `https://<your-production-domain>` (e.g. `https://fittrack-ai.vercel.app`) |
| Redirect URLs | `http://localhost:3000/**` |
| | `https://<your-production-domain>/**` |
| | `https://*-<your-vercel-team-or-account-slug>.vercel.app/**` (preview deployments) |

Email links go to `/auth/callback?next=…`, and a link is rejected unless its host matches one of these. `*` matches within one host label and `**` matches any path. ([Supabase docs](https://supabase.com/docs/guides/auth/redirect-urls))

**Authentication → Providers → Email**

- **Confirm email: on** (recommended). Sign-up shows "check your email". The link signs the user in and opens onboarding.
- **Minimum password length:** 8, to match the sign-up form.

**Email sending limits.** This matters before you share the app.

- Supabase's built-in email sender only delivers to **members of your Supabase organization**. Other addresses fail with *"Email address not authorized"*. It also allows only about **2 emails per hour**, and Supabase can change that without notice. ([Supabase docs](https://supabase.com/docs/guides/auth/auth-smtp))
- That is enough to test with your own address. For real users, set up custom SMTP under **Authentication → Emails → SMTP Settings**. Resend, Brevo and others have free tiers. The default limit then becomes 30/hour, adjustable under **Rate Limits**.
- If you can't set up SMTP yet, you can turn **Confirm email** off temporarily. Sign-up then logs users straight in. Password-reset emails still need a working sender.

**Email templates (optional, recommended once you have SMTP).** The default templates use the PKCE flow. The link only works in the **same browser** that requested it, because the code verifier is a cookie. To make links work on any device, point the templates at `/auth/confirm`, which the app already supports:

- *Confirm signup*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
- *Reset password*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`

## 4. Create the Gemini API key (you)

1. Open [Google AI Studio → API keys](https://aistudio.google.com/apikey) and create a key. Use a dedicated Google Cloud project if you can.
2. The default model is **`gemini-3.5-flash-lite`**: stable and on the free tier. `gemini-2.5-flash` was shut down on 2026-12-01. To use another model, set `GEMINI_MODEL`, e.g. `gemini-3.6-flash`.
3. Check the live key and model once:
   ```bash
   GEMINI_API_KEY=… npm run smoke:gemini
   ```
   This makes 3 requests. Free-tier rate limits are per project; see [AI Studio → Rate limit](https://aistudio.google.com/rate-limit).

The key is server-only. It has no `NEXT_PUBLIC_` prefix and is read only by `lib/ai/gemini.ts` in route handlers.

## 5. Import into Vercel (you)

1. Vercel → **Add New → Project** → import the GitHub repository. The framework is detected as Next.js; keep the default build settings.
2. **Node.js version:** `package.json` pins `engines.node` to 24.x, and Vercel uses that.
3. **Environment variables** (Project → Settings → Environment Variables):

| Variable | Production | Preview | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✓ | ✓ | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✓ | ✓ | `sb_publishable_…` |
| `AI_PROVIDER` | `gemini` | `gemini` or `mock` | `mock` is **refused on production** (`VERCEL_ENV=production`): the server won't start |
| `GEMINI_API_KEY` | ✓ | ✓ if gemini | Mark **Sensitive** |
| `GEMINI_MODEL` | optional | optional | |

Do **not** add the Supabase secret/service-role key.

4. Deploy. `NEXT_PUBLIC_*` values are built into the bundle, so **redeploy after changing them**.

**Function duration.** The AI routes set `maxDuration = 60`. Gemini calls time out after 25 s and get one retry. On Vercel Hobby with Fluid compute, the default and the maximum are both 300 s ([docs](https://vercel.com/docs/functions/configuring-functions/duration)), so plan generation fits with room to spare.

## 6. Verify the deployment

```bash
npm run smoke:deploy -- https://<your-production-domain>
```

This checks `/api/health` (app, config and database), the landing page, security headers, the redirect from protected pages to `/login`, `401` from the APIs, and that no secrets appear in the HTML.

Then a short manual pass:

1. Sign up with an address that can receive mail (an org member's, or any address once SMTP is set up), click the link, complete onboarding.
2. Log a day with food, check the dashboard, then generate this week's plan.
3. Log out, then reset your password through **Forgot your password?**.

`GET /api/health` returns `200 {"status":"ok"}` when the app is healthy and `503 {"status":"degraded"}` when something is wrong. It never includes configuration details, so it is safe to point an uptime monitor at it.

## 7. Roll back

- **App:** Vercel → Deployments → pick the last good deployment → **⋯ → Promote to Production** (instant rollback). Or `git revert` the bad commit and push.
- **Database:** migrations only add things (columns with defaults, new tables, policies, functions), so an older app version keeps working on the newer schema. Do **not** run destructive SQL to "undo" a migration. If a migration itself is wrong, write a new forward migration that fixes it, and test it locally with `npx supabase db reset` before `db push`.
- **Data recovery:** free-tier projects get daily backups (Dashboard → Database → Backups). Restoring replaces the whole database.
- **Secrets:** if a key leaks, rotate it. Gemini: delete it in AI Studio and create a new one. Supabase: create a new publishable key, then revoke the old one. Update Vercel and redeploy.

---

## Local development reference

```bash
npm ci
npx supabase start                         # needs Docker; prints URL + keys
node scripts/supabase-env.mjs > .env.local # URL, publishable key, DB + Mailpit URLs
echo "AI_PROVIDER=mock" >> .env.local
npm run dev                                # http://localhost:3000
```

Confirmation and reset emails go to Mailpit at http://127.0.0.1:54324. If Docker isn't available, the Supabase CLI also offers an experimental native local stack (`SUPABASE_EXPERIMENTAL_STACK=1 npx supabase init --force`). It rewrites `supabase/config.jsonc`, so try it on a copy first.
