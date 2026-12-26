# Bakery ads tracking and local ad spend

Experimental local ads setup for DoughForge-hosted bakery shops and sites. Each bakery stores its own Meta Pixel ID, Google Ads ID, and optional Google conversion label. Tags stay off until a visitor grants marketing consent. Nothing is sent to Meta or Google from the server, and ad platforms are not connected.

## Where it appears

- Workspace card: `/workspace`
- Tracking IDs: `GET` and `PATCH /api/workspace/ads`
- Local ad spend: `GET` and `POST /api/workspace/ad-spend`
- Live bakery shop and site: `/shop/[slug]` and `/site/[slug]`
- Privacy export: `GET /api/workspace/export`

Owners and managers can save tracking IDs and record ad spend. Employees can read those records. Other bakeries cannot. Logged-out visitors cannot read the workspace APIs.

## Tracking IDs

- Meta Pixel IDs must be 5 to 20 digits.
- Google Ads IDs must look like `AW-123456789`.
- A Google conversion label needs a Google Ads ID and may use letters, numbers, underscores, or hyphens.
- Empty values clear a stored ID.

Live `/shop/[slug]` and `/site/[slug]` can load that bakery’s tags after marketing consent is granted. Demo `/shop` and `/site`, `/`, `/cutter`, and the workspace do not load bakery tags. Public shop and site JSON still omit tracking IDs, bakery IDs, and ad spend.

Unknown or closed public slugs return empty tags and do not reveal whether a slug exists.

## Consent

Marketing consent still defaults to denied and stays in local storage. Essential auth cookies may run without marketing consent. First-party page views stay cookieless. DoughForge itself does not set advertising cookies. After consent, a bakery’s Meta or Google tag may set that platform’s cookies on that bakery’s public shop or site.

## Local ad spend

Owners and managers can record amount, date, platform (`meta`, `google`, or `other`), and an optional note. The local bakery report totals those records. Platforms are not queried. Missing records show `$0.00` local spend, not a connected ads account.

## Isolation and fail-closed behavior

- Tracking IDs and spend stay on one bakery.
- Forged `bakeryId` values fail closed.
- If `MONGODB_URI`, `MONGODB_DB`, or `BETTER_AUTH_SECRET` is missing, workspace ads APIs fail closed. `/` and demo `/shop` keep working.
- Privacy export includes ads settings and spend for owners and managers. Restore keeps those records on the same bakery ID.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-ads-tracking.test.ts` covers tenant isolation, employee write denial, public shop JSON omissions, local spend in the report, restore, parser rejection, consent gating, and the absence of tags on demo pages.

## Out of scope

Server-side conversion APIs, ad-platform account connections, Stripe, SMS, custom domains, live Kay & Rose data, and production deploy. First-party events remain in `Documentation/bakery-first-party-analytics.md`. Local reporting remains in `Documentation/bakery-local-reporting.md`.
