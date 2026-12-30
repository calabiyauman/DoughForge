# Bakery first-party analytics

Experimental local event tracking for DoughForge and DoughForge-hosted bakery sites. Events stay in the bakery workspace store. Nothing is sent to Meta, Google, or another ad platform.

## Events

- Page view
- Sign-up
- Onboarding complete
- Campaign draft saved
- Order started
- Order completed

DoughForge homepage, demo, sign-up, sign-in, privacy, terms, cookie cutter, Recipe Lab, sample shop, sample site, and signed-in workspace page views are recorded as platform or bakery events. Live `/shop/[slug]` and `/site/[slug]` page views are tenant-scoped from the public slug.

Sign-up is recorded after a successful local account creation. Onboarding complete, campaign draft saved, order started, and order completed are recorded by the workspace after those local flows succeed. Public intake accepts page views only.

## What a page view saves

Views saved from December 27, 2026 also have a `visit`:

- `referrer`: the referring website's name, or `direct`, `internal` or `other`. The browser never sends the full link.
- `device`: phone, tablet, desktop or unknown, worked out from the browser's user agent, which isn't saved.
- `source`, `medium`, `campaign`: from `utm_` tags, up to 60 characters. Anything with an `@` is dropped.

Older views don't have these and show as "Not recorded". IP addresses, other query values and visitor IDs are never saved. The intake refuses other websites and more than 2 KB, and answers 204 without saving for known bots, `/admin` and the site owner. The site owner's report is described in `Documentation/site-admin.md`.

## Isolation and fail-closed behavior

- Events for a bakery stay on that bakery. Other bakeries cannot read or write them.
- Owners, managers, and employees can read bakery analytics, matching other workspace read patterns.
- Public intake returns `{ recorded: true }` and does not include bakery IDs, emails, customer names, or kitchen data.
- Unknown shop or site slugs are stored as platform page views so the response does not reveal whether a slug exists.
- If `MONGODB_URI`, `MONGODB_DB`, or `BETTER_AUTH_SECRET` is missing, analytics APIs fail closed. `/` and `/shop` keep working.

## Consent and ads

Marketing consent defaults to denied and is stored in local storage. Marketing pixels stay off unless that local consent value is `granted`. First-party page views stay cookieless. DoughForge itself does not set advertising cookies. Essential auth cookies may run without marketing consent. Live bakery shops and sites may load that bakery’s Meta or Google tag after consent if tracking IDs are stored. See `Documentation/bakery-ads-tracking.md`.

## Retention

The workspace demo adds a `/demo` page view. A completed early access form adds `early_access_requested`, recorded by the server with no personal details. Page views from DoughForge’s own public pages are sent without cookies, so they never touch a signed-in session.

Local analytics events are kept for 90 days. Older events are dropped on read and write. Data is not sent to third parties.

Bakery privacy export JSON includes the bakery analytics summary and retained events for owners and managers. See `Documentation/bakery-privacy-export-deletion.md`.

## Where it appears

- Public intake: `POST /api/analytics/events` (`dynamic = 'force-dynamic'` because the route may read the signed-in session)
- Bakery read: `GET /api/workspace/analytics`
- Workspace card: `/workspace`
- Backup: `GET /api/workspace/export`
- Consent control: public DoughForge pages, default denied

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-first-party-analytics.test.ts` covers recorded events, tenant isolation, employee reads, public intake omissions, forged events, fail-closed marketing pixels, and the absence of Meta/Google tags on DoughForge homepage and first-party intake. Live bakery shop and site tags are covered in `Documentation/bakery-ads-tracking.md`.

## Local bakery report

Workspace members can also read a tenant-scoped local report for profit, repeat sales, lost orders, and a documented hours-saved estimate. That report uses catalog cost, imported sales, requests, waitlists, and campaign drafts. Ad spend totals bakery-entered local records. See `Documentation/bakery-local-reporting.md` and `Documentation/bakery-ads-tracking.md`.

## Out of scope

Server-side ad conversions, Stripe, SMS, custom domains, live bakery data, and production deploy. Tenant-isolated tracking IDs and consent-gated tags are in `Documentation/bakery-ads-tracking.md`. See also `Documentation/bakery-websites-and-ads-analytics.md`, `Documentation/bakery-multi-location-capacity.md`, `Documentation/bakery-privacy-export-deletion.md`, and `Documentation/bakery-local-reporting.md`.
