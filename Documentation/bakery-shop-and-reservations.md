# Bakery shop and reservations

Public request shop modeled on a bakery site like Kay & Rose: customers browse listed catalog items, add them to a request, and send pickup or delivery details. Submitting a request does not take payment. The bakery confirms availability and pricing from the workspace.

This work does not change kayandrose.com or Kay & Rose production systems. Sample shop copy and photos are demo data.

## Customer pages

- `/shop` sample request shop that works without sign-in
- `/shop/[slug]` live bakery shop after onboarding
- Requests need a real calendar date that meets item lead time and the shop earliest-request date in the bakery timezone
- Duplicate line items in one request are combined before the capacity check
- Requests that exceed remaining daily capacity are waitlisted. Waitlisted requests do not reserve capacity
- Duplicate pending `requested` or `waitlisted` matches from the same email, date, fulfillment, and items are rejected
- Public shop JSON lists customer-facing catalog fields only. It does not include bakery IDs, daily capacity, recorded item cost, or unlisted items
- Public request receipts omit bakery IDs and customer contact fields
- Photos on a listed item can be read from `/api/storefront/[slug]/photos/[id]`. Unlisted or private uploads stay behind workspace sign-in

## Bakery backend

Signed-in owners and managers can:

- Edit shop headline, intro, banner, earliest request date, pickup and delivery notes, delivery fees, and deposit percent at `/workspace/shop`
- Edit catalog descriptions, categories, occasions, notice labels, fulfillment, shop button text, and whether an item is listed
- Confirm or decline incoming requests, and move waitlisted requests to the request queue when capacity allows
- Mark confirmed requests ready for pickup or delivery, then mark them completed
- Print a production list of confirmed and ready orders for a bakery date
- Read local invoices and record deposits received outside DoughForge

Employees can read requests, the production list, invoices, and kitchen inventory. They cannot change shop settings, request status, or recorded amounts. See `Documentation/bakery-approval-and-production.md`, `Documentation/bakery-waitlists-invoices.md`, and `Documentation/bakery-recipes-inventory.md`.

## Routes

- `/shop`, `/shop/[slug]`
- `/site`, `/site/[slug]`
- `/workspace/shop`, `/workspace/site`
- `/api/storefront/[slug]`, `/api/storefront/[slug]/requests`, `/api/storefront/[slug]/photos/[id]`
- `/api/workspace/storefront`, `/api/workspace/requests`, `/api/workspace/requests/[id]`, `/api/workspace/production`
- `/api/workspace/invoices`, `/api/workspace/invoices/[id]/deposit`

## Out of scope

Card payments, Toast or Square checkout, custom domains, live Kay & Rose order data, and production deploy.
