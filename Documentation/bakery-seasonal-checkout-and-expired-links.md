# Seasonal request checkout and expired public links

Experimental local work for DoughForge-hosted bakery shops and sites. Customers still send a request. This page does not take payment, connect Stripe, or change a live bakery website.

## Seasonal checkout window

Owners and managers can set an optional public seasonal window on `/workspace/shop`:

- Start and end calendar dates in the bakery timezone
- Optional seasonal headline
- Catalog items marked seasonal

Outside the window, seasonal items stay off `/shop/[slug]` and `/site/[slug]`. Regular listed items remain available while the shop is open. Inside the window, customers can request seasonal items with the same request cart. Capacity, waitlists, multi-location rules, lead times, and duplicate pending-order checks still apply.

A window needs both dates. The end date is inclusive. If no window is set, seasonal items stay hidden.

## Expired public links

Owners and managers can set optional availability dates:

- Shop dates on `/workspace/shop`
- Site dates on `/workspace/site`

After the until date in the bakery timezone, `/shop/[slug]` and `/site/[slug]` show a closed or expired state. Before the from date, those links show a not-yet-open state. Unknown slugs still return not found and do not name another bakery. Demo `/shop` and `/site` stay available.

The local kill switch still closes public shops and sites before these date checks. Public shop and site JSON still omit bakery IDs, daily capacity, location capacities, recorded cost, and unlisted items.

## Restore and export

Privacy export and bakery restore include the new shop, site, and seasonal fields, plus the catalog seasonal flag. See `Documentation/bakery-privacy-export-deletion.md` and `Documentation/bakery-mobile-accessibility-and-recovery.md`.

## Routes

- `/shop/[slug]`, `/site/[slug]`
- `/workspace/shop`, `/workspace/site`, `/workspace`
- `PATCH /api/workspace/storefront`, `PATCH /api/workspace/site`
- `/api/storefront/[slug]`, `/api/storefront/[slug]/requests`, `/api/site/[slug]`

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-seasonal-checkout-expired-links.test.ts` covers seasonal open and closed windows, expired shop and site links, unknown slugs, duplicate order rejection, tenant isolation, public payload omission, kill switch, waitlists, and restore.

## Out of scope

Card payments, custom domains, live bakery data, Meta or Google tags, and production deploy.
