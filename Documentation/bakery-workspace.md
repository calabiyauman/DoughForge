# Bakery workspace (milestone 1)

Authenticated multi-bakery workspace for DoughForge. The public marketing page, `/demo`, trends APIs, and `/cutter` remain available without sign-in. Workspace, sign-in, and fail-closed screens use the shared DoughForge chrome in `Documentation/design-system.md`.

## What this adds

- Email/password accounts with Better Auth
- MongoDB Atlas-compatible storage for users, sessions, bakeries, memberships, locations, and campaign drafts
- First-owner onboarding for bakery name, timezone, locations, hours, tone, and branding
- Server-side tenant checks for owner, manager, and employee roles
- Fail-closed behavior when workspace environment variables are missing

Work left in a browser by the former Studio is copied only when an owner or manager agrees. See [Where the Studio went](workspace-layout.md#where-the-studio-went).

## Environment names

Set these in local `.env.local` or the host environment. Do not commit values.

- `MONGODB_URI`
- `MONGODB_DB`
- `BETTER_AUTH_SECRET` (at least 32 characters)
- `BETTER_AUTH_URL` (local example: `http://localhost:3000`)
- `DOUGHFORGE_KILL_SWITCH` (optional local launch gate; leave unset for the safe default)
- Billing preview names are listed in `Documentation/bakery-billing.md`. Leave them unset to keep pack checkout and Stripe webhooks fail-closed.

If any required name is missing, or `BETTER_AUTH_SECRET` is shorter than 32 characters, `/workspace` and `/api/auth/*` return an unavailable/fail-closed response. `/`, `/cutter`, and `/demo` keep working. Workspace API routes that read the session through `headers()` export `dynamic = 'force-dynamic'` so `next build` does not statically render them. The kill switch can close public bakery shops, branded sites, website import, AI context import, analytics intake, and/or new onboarding without a production deploy. See `Documentation/bakery-kill-switch-and-isolation.md`. If a local Mongo URI asks for the invalid write-concern mode `major`, DoughForge rewrites it to `majority` in memory and treats a successful local write-concern quirk as complete. See `Documentation/bakery-local-mongo-writes.md`.

## Local development

1. Run a local MongoDB or Atlas cluster.
2. Copy `.env.example` to `.env.local` and fill in the names above.
3. `npm install`
4. `npm run dev`
5. Open `/sign-up`, complete onboarding, save a campaign draft, sign out, and sign back in.

`.npmrc` sets `legacy-peer-deps=true` so a clean install can keep Better Auth on Zod 4 while the OpenAI package still lists an optional Zod 3 peer. The app does not import Zod directly.

Tests use an in-memory store and do not need Atlas:

```bash
npm test
npm run typecheck
npm run build
```

## Pilot fixture

"Fill in a sample bakery" during onboarding uses Sample Street Bakery, with Main Street and Market Hall in made-up Exampleville, MN (`lib/workspace/sampleOnboarding.ts`), the same bakery as the demo and sample shop. The sample pilot fixture in `lib/workspace/pilotFixture.ts` is test data only. It does not read or change live bakery production systems or customer records.

## Routes

- `/sign-in`, `/sign-up`
- `/workspace`, `/workspace/onboarding`, `/workspace/shop`, `/workspace/kitchen`, `/workspace/site`, `/workspace/context`, `/workspace/support`
- `/shop`, `/shop/[slug]`, `/site`, `/site/[slug]`
- `/api/auth/*`
- `/api/workspace`, `/api/workspace/onboarding`, `/api/workspace/campaigns`, `/api/workspace/campaigns/generate`, `/api/workspace/campaigns/[id]/approve`, `/api/workspace/production`, `/api/workspace/invoices`, `/api/workspace/invoices/[id]/deposit`, `/api/workspace/ingredients`, `/api/workspace/ingredients/[id]`, `/api/workspace/recipes`, `/api/workspace/inventory/purchase`, `/api/workspace/inventory/waste`
- `/api/workspace/catalog`, `/api/workspace/catalog/[id]/locations`, `/api/workspace/location-capacities`, `/api/workspace/sales`, `/api/workspace/export`, `/api/workspace/restore`, `/api/workspace/delete`, `/api/workspace/analytics`, `/api/workspace/reports`, `/api/workspace/support`, `/api/workspace/ads`, `/api/workspace/ad-spend`, `/api/workspace/context`, `/api/workspace/context/import`, `/api/workspace/context/import/apply`
- `/api/workspace/photos`, `/api/workspace/health` (includes local kill-switch status and other secret-free operational checks), `/api/workspace/site`, `/api/workspace/site/import`, `/api/workspace/site/import/apply`
- `/api/site/[slug]`, `/api/site/[slug]/photos/[id]`
- `/api/analytics/events`
- `/shop/[slug]/order/[token]`, `/api/workspace/payments`, `/api/workspace/chat-button`

## Out of scope for this milestone

Payment processing, SMS, social publishing, ads analytics, production deploy, and live bakery data. Website and ads tracking plans live in `Documentation/bakery-websites-and-ads-analytics.md`. Experimental first-party events are in `Documentation/bakery-first-party-analytics.md`. Experimental catalog, sales CSV, and backup work is in `Documentation/bakery-catalog-onboarding.md`. Workspace local recommendations are in `Documentation/bakery-local-recommendations.md`. Experimental marketing drafts are in `Documentation/bakery-marketing-drafts.md`. Campaign approval and production lists are in `Documentation/bakery-approval-and-production.md`. Waitlists, invoices, and recorded deposits are in `Documentation/bakery-waitlists-invoices.md`. Recipes, ingredient purchases, inventory, and waste are in `Documentation/bakery-recipes-inventory.md`. Branded sites and website import are in `Documentation/bakery-branded-sites.md`. Multi-location daily capacity is in `Documentation/bakery-multi-location-capacity.md`. Experimental privacy export, deletion, retention, and marketing consent are in `Documentation/bakery-privacy-export-deletion.md`. Experimental kill switch and isolation review are in `Documentation/bakery-kill-switch-and-isolation.md`. Experimental mobile accessibility and the local recovery drill are in `Documentation/bakery-mobile-accessibility-and-recovery.md`. Experimental seasonal request checkout and expired public shop or site links are in `Documentation/bakery-seasonal-checkout-and-expired-links.md`. Experimental local bakery reporting for profit, repeat sales, lost orders, and hours-saved estimates is in `Documentation/bakery-local-reporting.md`. Experimental local launch monitoring and the bakery support view are in `Documentation/bakery-local-monitoring.md`. Experimental local Mongo write-concern handling is in `Documentation/bakery-local-mongo-writes.md`. Experimental ads tracking and local ad spend are in `Documentation/bakery-ads-tracking.md`. Experimental AI account context import is in `Documentation/bakery-ai-context-import.md`.

Links to a bakery's own Venmo or Cash App are in `Documentation/venmo-cash-app-payments.md`. The Messenger chat button on public shops and sites is in `Documentation/shop-messenger-chat.md`.
