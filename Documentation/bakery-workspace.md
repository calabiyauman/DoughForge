# Bakery workspace (milestone 1)

Authenticated multi-bakery workspace for DoughForge. The public marketing page, `/studio.html` demo, trends APIs, and `/cutter` remain available without sign-in. Workspace, sign-in, and fail-closed screens use the shared DoughForge chrome in `Documentation/design-system.md`.

## What this adds

- Email/password accounts with Better Auth
- MongoDB Atlas-compatible storage for users, sessions, bakeries, memberships, locations, and campaign drafts
- First-owner onboarding for bakery name, timezone, locations, hours, tone, and branding
- Server-side tenant checks for owner, manager, and employee roles
- Fail-closed behavior when workspace environment variables are missing

Public IndexedDB demo records are never uploaded automatically.

## Environment names

Set these in local `.env.local` or the host environment. Do not commit values.

- `MONGODB_URI`
- `MONGODB_DB`
- `BETTER_AUTH_SECRET` (at least 32 characters)
- `BETTER_AUTH_URL` (local example: `http://localhost:3000`)

If any required name is missing, or `BETTER_AUTH_SECRET` is shorter than 32 characters, `/workspace` and `/api/auth/*` return an unavailable/fail-closed response. `/`, `/cutter`, and `/studio.html` keep working.

## Local development

1. Run a local MongoDB or Atlas cluster.
2. Copy `.env.example` to `.env.local` and fill in the names above.
3. `npm install`
4. `npm run dev`
5. Open `/sign-up`, complete onboarding, save a campaign draft, sign out, and sign back in.

Tests use an in-memory store and do not need Atlas:

```bash
npm test
npm run typecheck
npm run build
```

## Pilot fixture

Onboarding can fill sample values for Kay & Rose, Johnsonburg and Kane PA, `America/New_York`. That fixture is test data only. It does not read or change Kay & Rose production systems or customer records.

## Routes

- `/sign-in`, `/sign-up`
- `/workspace`, `/workspace/onboarding`, `/workspace/shop`
- `/shop`, `/shop/[slug]`
- `/api/auth/*`
- `/api/workspace`, `/api/workspace/onboarding`, `/api/workspace/campaigns`, `/api/workspace/campaigns/generate`, `/api/workspace/campaigns/[id]/approve`, `/api/workspace/production`, `/api/workspace/invoices`, `/api/workspace/invoices/[id]/deposit`
- `/api/workspace/catalog`, `/api/workspace/sales`, `/api/workspace/export`
- `/api/workspace/photos`, `/api/workspace/health`

## Out of scope for this milestone

Payments, SMS, social publishing, website import or site creation, ads analytics, production deploy, and live Kay & Rose data. Website and ads tracking plans live in `Documentation/bakery-websites-and-ads-analytics.md`. Experimental catalog, sales CSV, and backup work is in `Documentation/bakery-catalog-onboarding.md`. Workspace local recommendations are in `Documentation/bakery-local-recommendations.md`. Experimental marketing drafts are in `Documentation/bakery-marketing-drafts.md`. Campaign approval and production lists are in `Documentation/bakery-approval-and-production.md`. Waitlists, invoices, and recorded deposits are in `Documentation/bakery-waitlists-invoices.md`.
