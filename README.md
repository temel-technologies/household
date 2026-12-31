# Household

A household management app (Expo, web first, native later). Module 1 is **tasks**: recurring chores, evening planning, swipe-to-done, and an effort log per partner.

## Run it locally

Needs Docker running.

```bash
npm install
npm run db        # local Supabase on :54521 (applies supabase/migrations)
npx expo start --web --port 8090
```

`.env.local` points the app at the local Supabase. For a hosted project, copy `.env.example` and fill in its URL and publishable key.

## Food

One page (`/food`) with the week's dinners, the grocery list and what goes off first, plus a planner that picks dinners around what needs using and the budget. The pack and portion maths is in `src/lib/food/plan.ts`; common foods (pack sizes, how long they keep, rough prices) are in `src/lib/food/catalog.ts`.

Photo reading and recipe search run in a Supabase Edge Function (`supabase/functions/food`) so their keys never reach the app. Without keys the rest works, with saved and built-in dinners. To try them locally:

```bash
cp supabase/functions/.env.example supabase/functions/.env   # then fill in the two keys
npx supabase functions serve food --env-file supabase/functions/.env
```

For a hosted project:

```bash
npx supabase db push
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy food
```

- Photos and pasted links are read by Claude (Opus 5.6, which needs 30-day data retention on the Claude account).
- Recipe ideas come from Spoonacular. Its terms only allow keeping a recipe's id, title and picture, so the rest is looked up again after an hour. The free plan has 50 points a day; planning a week uses about 5.
- Each household is limited to 40 photo or link reads and 60 recipe lookups a day (`food_count_use`).

## Receipts

Parking receipts to claim back (`/receipts`), private to whoever added them. Upload a zip or photos; each one's price and date are read by Claude in the `receipts` Edge Function, then grouped by day. Anything that can't be read for certain is left blank to fill in. iPhone photos (HEIC) are converted in the browser, and the same photo is never added twice.

It needs Supabase Storage (a private `receipts` bucket, made by the migration) and the same `ANTHROPIC_API_KEY` as Food. Serve every function locally with `npx supabase functions serve --env-file supabase/functions/.env`, or deploy this one with `npx supabase functions deploy receipts`. Each person is limited to 200 reads a day (`receipt_count_use`).

## Local test accounts

Created against the **local** Supabase only (it doesn't exist anywhere else):

| Name | Email | Password |
| --- | --- | --- |
| Alex | `alex@household.test` | `localdev123` |
| Sam | `sam@household.test` | `localdev123` |
| Robin | `robin@household.test` | `localdev123` |

Sam is already in Alex's household (used to check that personal finance accounts stay private). Robin has a household of their own with no finance accounts (used to check that envelopes work before any accounts are added).

To test the partner flow with a fresh account, sign up a second account in another browser profile or a private window. On the onboarding screen, choose **Join your partner** and enter the invite code from Alex's Settings tab.

## Checks

```bash
npm test           # recurrence + list logic (vitest)
npm run typecheck
npx expo lint
```
