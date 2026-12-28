# Bakery local reporting

Imported sales by period and location, plus sales after product cost, repeat sales, lost orders, and hours-saved estimates. The report is computed from existing workspace records. It stays inside one bakery. Nothing is sent to Stripe, Meta, Google, or another ad platform.

## Where it appears

- Reports: `/workspace/sales`, and `/demo#sales` with sample data
- Bakery read: `GET /api/workspace/reports`
- Snapshot JSON: `GET /api/workspace` includes `report` for a signed-in member of that bakery
- Privacy export: `GET /api/workspace/export` includes the computed report for owners and managers

Owners, managers, and employees can read the report, matching other workspace reads. Other bakeries cannot. Logged-out visitors cannot. Public `/`, `/shop`, `/shop/[slug]`, and `/api/storefront/[slug]` do not include the report, customer emails from the report, recorded cost, or bakery IDs.

## Imported sales by period

`lib/workspace/salesReport.ts` is the only place that totals imported sales. Reports, campaign ideas, the assistant and the demo all use it, so they show the same numbers.

- **Dates.** Last 7 days (the default), Last 30 days or All recorded sales. Today is the last day, in the bakery's time zone. The actual dates are shown under the heading.
- **Rows add up.** The products, names that aren't in the product list, and custom amounts add up to the total above them.
- **Longer totals.** An imported total that covers more days than the period isn't counted in it. The page says how many items and how much money that leaves out.
- **Goals.** Imported sales are compared with the weekly sales goal. The weekly order goal is compared only with completed DoughForge orders, because a sales file has no order count. Items are never compared with orders. Goals show only for the last 7 days and all locations.
- **Locations.** With more than one location, the page can show one of them, and compares all of them side by side for the same dates. "No location recorded" and "Locations you removed" get their own column when there are such sales, so the columns add up to All.

The choice is in the address, for example `/workspace/sales?period=30-days&location=…`. An unknown period or location falls back to the default.

## Left after product cost

A product's price minus its saved product cost is shown as "$2.00 left after product cost", never as profit. It leaves out labor, rent and fees unless the owner put them in the cost, and each page says that once. If the average sale price differs from the current price, both are shown. The wording is in `lib/workspace/productCost.ts`.

## How your bakery is doing

This card covers everything recorded so far, and each number says so. It isn't changed by the period or location chosen above.

### Repeat sales

Customers whose email appears on more than one **confirmed**, **ready**, or **completed** request. Emails stay in the authenticated workspace and privacy export. They are omitted from public shop and site payloads.

Imported sales rows do not include customer emails, so they are omitted from repeat-sale identity.

### Lost orders

- Declined requests
- Waitlisted requests that never became confirmed

Capacity overflow is stored as a waitlisted request. There is no separate capacity-rejection record, so those waitlisted requests are counted as lost orders and also listed as capacity waitlists.

### Sales after product cost

This was called profit. In code it is still `report.profit`.

Item revenue comes from completed request line items and imported sales. Catalog `priceCents` is used when a request is created; completed requests keep the recorded line prices. Optional catalog `costCents` is used when it is recorded.

If cost is missing for a sold item, that line’s contribution is **unavailable**. DoughForge does not invent a cost or treat missing cost as zero. If some lines have cost and others do not, overall contribution stays unavailable and the report shows what is left on the costed lines, and how much of the sales has no cost.

Delivery fees on completed requests are shown separately and are not treated as item profit. Recorded invoice deposits are operational records; they are not used as a substitute for missing item cost.

### Ad spend

Ad spend totals bakery-entered local records for Meta, Google, or other. If none are recorded, the total is **$0.00**. Ad platforms are not connected, so this is not a live ads-account balance. See `Documentation/bakery-ads-tracking.md`.

### Hours saved

This is a documented local estimate, not measured real-world time:

```
estimated hours saved =
  (campaign drafts saved × 0.25)
  + (distinct dates with confirmed, ready, or completed orders × 0.50)
  + (completed orders × 0.20)
```

Campaign drafts are stored workspace records. Production lists are generated on demand and are not stored, so the estimate uses distinct dates that would appear on a production list. Completed orders are requests with status `completed`.

## Isolation and fail-closed behavior

- Reports are tenant-scoped to the signed-in member’s bakery.
- Forged `bakeryId` values fail closed.
- If `MONGODB_URI`, `MONGODB_DB`, or `BETTER_AUTH_SECRET` is missing, workspace report APIs fail closed. `/` and `/shop` keep working.
- Restore recomputes the report from restored operational records. The computed report in an export is ignored as a stored record.

## Tests

```bash
npm test
npm run typecheck
```

`tests/stores/sales-report.test.ts` covers rows adding up for each period, time zone and period edges, multi-day totals, goals, locations, isolation, and export and restore. `tests/workspace-local-reporting.test.ts` covers repeat sales, lost orders, missing-cost contribution, hours-saved estimates, employee reads, tenant isolation, public shop omissions, privacy export, and same-bakery restore.

## Out of scope

Stripe, paid allowances, admin billing, ad-platform connections, SMS, custom domains, live Kay & Rose data, and production deploy. First-party events remain in `Documentation/bakery-first-party-analytics.md`. Tenant-isolated tracking IDs are in `Documentation/bakery-ads-tracking.md`.
