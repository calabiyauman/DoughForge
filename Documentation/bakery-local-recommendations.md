# Bakery local recommendations (milestone 3)

Experimental workspace-only recommendations for an onboarded bakery. Public studio Trends and `/api/trends` stay on public samples. These readings use that bakery’s catalog, imported sales, optional item cost, hours, lead time, and weekly goals.

## Where it appears

- Workspace: `/workspace` Local recommendations card
- Snapshot JSON: `/api/workspace` includes `recommendations` for a signed-in member of that bakery
- Catalog form: optional item cost, used only inside the workspace

The public shop, `/shop`, and `/api/storefront/[slug]` omit item cost.

## What it computes

- Last 7 calendar days of imported sales in the bakery timezone, compared with weekly order and revenue goals
- Historical sales matched to catalog items by name
- Estimated unit margin only when a catalog cost is recorded
- A posting window from bakery hours and item lead time
- Honest unavailable notes when sales or costs are missing

Sales rows that do not match a catalog name still appear, with margin unavailable. Another bakery cannot read these recommendations.

## Catalog cost

Owners and managers can record an optional cost on each catalog item. Employees can see the catalog and recommendations. They cannot edit items. If a catalog update omits cost, the previously recorded cost stays. Sending an empty cost clears it.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-recommendations.test.ts` covers sales matching, recorded margins, posting windows in the bakery timezone, tenant isolation, public shop omission of cost, and catalog updates that keep an omitted cost.

## Out of scope

Paid search or social APIs, scraping behind logins, regional event listings, live Kay & Rose sales files, and production deploy. Public Trends still does not include local sales or margins.
