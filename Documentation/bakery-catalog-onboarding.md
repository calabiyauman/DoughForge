# Bakery catalog and faster onboarding (milestone 2)

Experimental milestone 2 work for the signed-in bakery workspace. Public demo pages stay unchanged.

## What this adds

- Three-step onboarding for bakery details, locations and hours, then goals, lead time, and a voice sample
- December 26, 2026: step 2 now supports private, opt-in US ZIP planning, usual one-way miles and an optional longer-trip cap at each location. Editing a saved location retains its ID. New profiles start with the browser timezone and no state preset. See [Trends & events](bakery-trends.md#business-locations-and-monthly-scans) for sources, consent, coverage and monthly queue setup.
- Optional sample catalog items after onboarding. These are fixture values, not live Kay & Rose products
- Product catalog items with price, optional cost, https photo URL or private upload, daily capacity, per-location daily capacity, and lead time
- Catalog item edits. Omitting cost on an update keeps the previously recorded cost. If the product changed after the form was opened, the save is refused so newer changes aren't overwritten. API callers opt in by sending `expectedUpdatedAt`
- Workspace local recommendations from catalog, imported sales, optional cost, hours, and lead time. See `Documentation/bakery-local-recommendations.md`
- Tenant-private JPEG, PNG, and WebP uploads stored with the bakery, max 1.5 MB
- CSV sales import with column matching, a preview and duplicate protection. See [Sales import](bakery-sales-import.md)
- Tenant-scoped bakery privacy export JSON at `/api/workspace/export`. See `Documentation/bakery-privacy-export-deletion.md`.
- Usage estimates for catalog items, campaign drafts, sales rows, photo count, and stored bytes
- Workspace health at `/api/workspace/health`, including secret-free operational checks for kill switch, analytics intake, retention, on-demand export, and local restore
- Signed-in bakery support at `/workspace/support` with those checks plus catalog, request, and waitlist counts. See `Documentation/bakery-local-monitoring.md`

Employees can read catalog, photos, and sales. They can also add photos, and rename or delete the ones they added while no product, approved campaign or someone else's post uses them. Owners and managers can add or edit catalog items, manage every photo, set the bakery picture, import sales, and export a backup. Catalog shop fields and reservation requests are documented in `Documentation/bakery-shop-and-reservations.md`.

## Routes

- `/workspace` catalog, sales, local recommendations, campaign drafts, usage, monitoring, backup link, and a bakery support card
- `/workspace/onboarding` stepped bakery setup
- `/workspace/support` local launch checks and tenant usage counts
- `/api/workspace/catalog`, `/api/workspace/catalog/[id]`, `/api/workspace/photos`, `/api/workspace/photos/[id]`, `/api/workspace/logo`, `/api/workspace/sales`, `/api/workspace/export`, `/api/workspace/health`, `/api/workspace/support`

## Photo storage

Uploads are stored in MongoDB with the bakery ID. Workspace photo URLs require a signed-in member of that bakery. A listed shop item may also serve that photo on the public storefront photo route. So may the one picture or logo set on Bakery profile (see [Bakery picture](workspace-layout.md#bakery-picture)). Other uploads stay private. HTTPS photo URLs still work. A later object-storage move can keep the same tenant checks.

## Usage costs

The workspace shows record counts and estimated stored bytes. Dollar cost depends on the host MongoDB and app plan. This pass does not bill bakeries.

## Out of scope

Paid monitoring vendors, paid object storage, paid backup services, Stripe allowances, admin billing, live Kay & Rose sales files, ads tracking, and production deploy. Local support checks in `Documentation/bakery-local-monitoring.md` do not replace those later items.
