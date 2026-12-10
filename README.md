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

## Local test accounts

Created against the **local** Supabase only (it doesn't exist anywhere else):

| Name | Email | Password |
| --- | --- | --- |
| Alex | `alex@household.test` | `localdev123` |
| Sam | `sam@household.test` | `localdev123` |

Sam is already in Alex's household (used to check that personal finance accounts stay private).

To test the partner flow with a fresh account, sign up a second account in another browser profile or a private window. On the onboarding screen, choose **Join your partner** and enter the invite code from Alex's Settings tab.

## Checks

```bash
npm test           # recurrence + list logic (vitest)
npm run typecheck
npx expo lint
```
