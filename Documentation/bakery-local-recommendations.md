# Bakery local recommendations (milestone 3)

Experimental workspace-only recommendations for an onboarded bakery. Popular now (in the workspace and `/demo#popular`) and `/api/trends` stay on public samples. These readings use that bakery’s catalog, imported sales, optional item cost, hours, lead time, and weekly goals.

## Where it appears

- Workspace: `/workspace/campaigns`, ideas from your sales
- Snapshot JSON: `/api/workspace` includes `recommendations` for a signed-in member of that bakery
- Catalog form: optional item cost, used only inside the workspace

The public shop, `/shop`, and `/api/storefront/[slug]` omit item cost.

## What it computes

- The last 7 days of imported sales in the bakery timezone, with the dates shown. The headline and the product rows cover the same days and add up. Before, the rows used every recorded sale
- Imported sales compared with the weekly sales goal, and completed DoughForge orders with the weekly order goal. Items are never compared with orders
- What is left after product cost, only when a cost is saved. See [Bakery local reporting](bakery-local-reporting.md#left-after-product-cost)
- A posting window from bakery hours and item lead time
- Honest unavailable notes when sales or costs are missing

Sales rows that do not match a catalog name still appear, marked as not in the product list. Another bakery cannot read these recommendations.

## Catalog cost

Owners and managers can record an optional cost on each catalog item. Employees can see the catalog and recommendations. They cannot edit items. If a catalog update omits cost, the previously recorded cost stays. Sending an empty cost clears it.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-recommendations.test.ts` covers sales matching, product costs, posting windows in the bakery timezone, tenant isolation, public shop omission of cost, and catalog updates that keep an omitted cost.

## Out of scope

Paid search or social APIs, scraping behind logins, regional event listings, live Kay & Rose sales files, and production deploy. Public Trends still does not include local sales or margins.
