# Bakery catalog and faster onboarding (milestone 2)

Experimental milestone 2 work for the signed-in bakery workspace. Public demo pages stay unchanged.

## What this adds

- Three-step onboarding for bakery details, locations and hours, then goals, lead time, and a voice sample
- Optional sample catalog items after onboarding. These are fixture values, not live Kay & Rose products
- Product catalog items with price, optional cost, https photo URL or private upload, daily capacity, and lead time
- Catalog item edits. Omitting cost on an update keeps the previously recorded cost
- Workspace local recommendations from catalog, imported sales, optional cost, hours, and lead time. See `Documentation/bakery-local-recommendations.md`
- Tenant-private JPEG, PNG, and WebP uploads stored with the bakery, max 1.5 MB
- CSV sales import for `item,quantity,revenue,date`
- Tenant-scoped bakery backup JSON at `/api/workspace/export`
- Usage estimates for catalog items, campaign drafts, sales rows, photo count, and stored bytes
- Workspace health at `/api/workspace/health`

Employees can read catalog, photos, and sales. Owners and managers can add or edit catalog items, upload photos, import sales, and export a backup. Catalog shop fields and reservation requests are documented in `Documentation/bakery-shop-and-reservations.md`.

## Routes

- `/workspace` catalog, sales, local recommendations, campaign drafts, usage, monitoring, and backup link
- `/workspace/onboarding` stepped bakery setup
- `/api/workspace/catalog`, `/api/workspace/catalog/[id]`, `/api/workspace/photos`, `/api/workspace/photos/[id]`, `/api/workspace/sales`, `/api/workspace/export`, `/api/workspace/health`

## Photo storage

Uploads are stored in MongoDB with the bakery ID. Workspace photo URLs require a signed-in member of that bakery. A listed shop item may also serve that photo on the public storefront photo route. Unlisted uploads stay private. HTTPS photo URLs still work. A later object-storage move can keep the same tenant checks.

## Usage costs

The workspace shows record counts and estimated stored bytes. Dollar cost depends on the host MongoDB and app plan. This pass does not bill bakeries.

## Out of scope

Paid monitoring vendors, paid object storage, paid backup services, live Kay & Rose sales files, ads tracking, and production deploy.
