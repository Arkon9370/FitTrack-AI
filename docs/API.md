# FitTrack AI API reference

All endpoints except `/api/health` and the `/auth/*` handlers require a signed-in session (Supabase session cookies) and return `401` without one. Responses are JSON. Error responses have the form `{ "error": "message" }`.

| Method and path | Purpose | Request | Success response | Other statuses |
|---|---|---|---|---|
| `GET /api/profile` | Read the profile | None | `{ profile }` (or `null`) | 500 |
| `POST /api/profile` | Create the profile (onboarding) | Profile fields; optional `timezone`, `displayName`, `dietaryPreference`, `allergies`, `injuries` | `201 { profile }` | 400 (including an underweight target for an adult), 409 if it exists |
| `PATCH /api/profile` | Update the profile | Profile fields; an omitted optional field keeps the stored value, an empty string clears it | `{ profile }` | 400, 404 before onboarding |
| `POST /api/progress` | Save one day | `{ logDate, weightKg?, exercises?, foods? }`; an omitted field keeps the stored value, `null` or `[]` removes it | Day with totals, `foodSaved`, `nutritionWarning`, `rejectedFoods`, `canRetry` | 400 (future dates, impossible quantities, more than 16 hours of exercise), 429 with a partial save when the daily AI limit is reached |
| `GET /api/progress?date=YYYY-MM-DD` | Read one day | Query parameter | `{ date, dailyLog, exercises, foods, totals }` | 400 |
| `GET /api/progress?days=N` | List recent daily logs (1 to 90 days, default 30) | Query parameter | `{ dailyLogs }` | 500 |
| `DELETE /api/progress?date=YYYY-MM-DD` | Delete a day | Query parameter | `{ deleted: true, date }` | 400, 404 |
| `POST /api/nutrition` | Nutrition preview (not saved to the log) | `{ foods: [{ foodName, quantity, unit }] }` | `{ foods, totals, rejected }` | 400, 429, 502, 503 |
| `POST /api/nutrition/describe` | Turn a sentence into food lines (not saved to the log) | `{ text }`, 3 to 500 characters | `{ foods, totals, rejected }` | 400, 422 when no usable food is found, 429, 502, 503, 504 |
| `GET /api/insights` | AI insights for the last 14 days (cached) | None | `{ insights, cached }` or `{ insights: [], message }` | 429, 502 |
| `GET /api/fitness-plan` | List plans | None | `{ plans }` | 500 |
| `POST /api/fitness-plan` | Return this week's plan, or generate it if there is none, it no longer matches the profile, or `force` is set | `{ force?: boolean }` | `{ plan, cached }` | 400, 429, 502, 504 |
| `POST /api/demo` | Fill the signed-in anonymous account with sample data | `{ timezone? }` | `{ ready: true }` | 403 for a real account, 404 when the demo is off |
| `GET /api/health` | Health check | None | `{ status: "ok", checks }` | 503 when degraded |
| `GET /auth/callback` | Exchange an email link code for a session | `code`, `next` | Redirect to `next` | Redirect to `/login?notice=...` |
| `GET /auth/confirm` | Verify an email token hash | `token_hash`, `type`, `next` | Redirect to `next` | Redirect to `/login?notice=...` |

The `next` parameter only accepts same-origin relative paths.

## Food that is not believable

An estimate above 5,000 kcal, 500 g protein, 1,000 g carbohydrates or 500 g fat for one entry is left out. The other foods are saved, and `rejectedFoods` holds the position, name and a message for each one left out. If nothing in the list is usable, or the day adds up to more than 20,000 kcal, the stored food stays as it was. `canRetry` is true only when the AI itself failed.

## Daily AI limits

Each request that reaches the AI uses one unit of the user's daily limit. If the AI fails, the unit is given back, at most one day's limit per day.
