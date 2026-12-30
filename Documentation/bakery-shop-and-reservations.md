# Bakery shop and reservations

Public request shop for an independent bakery: customers browse listed catalog items, add them to a request, and send pickup or delivery details. Submitting a request does not take payment. The bakery confirms availability and pricing from the workspace.

This work does not change a live bakery website or live bakery production systems. Sample shop copy and photos are demo data.

## Customer pages

- `/shop` sample request shop that works without sign-in. It uses the demo bakery, Sample Street Bakery in the made-up town of Exampleville, and every button says “Add to request”. Its three sample photos still load from another bakery's website
- `/shop/[slug]` live bakery shop after onboarding
- `/shop/[slug]/order/[token]` order status page, offered when the bakery saved [Venmo or Cash App](venmo-cash-app-payments.md). Payment links appear there only after confirmation
- Open shops show a [Messenger chat button](shop-messenger-chat.md) when the bakery's Facebook Page has messaging on
- Requests need a real calendar date that meets item lead time and the shop earliest-request date in the bakery timezone
- When a bakery has more than one location, requests must include a public location ID
- Duplicate line items in one request are combined before the capacity check
- Requests that exceed remaining daily capacity for the chosen location are waitlisted. Waitlisted requests do not reserve capacity
- Duplicate pending `requested` or `waitlisted` matches from the same email, date, fulfillment, location, and items are rejected
- Seasonal catalog items stay off the public shop outside the optional seasonal window. Inside that window, customers can request them. No payment is taken
- If shop availability dates are set, `/shop/[slug]` shows a closed or expired state after the until date in the bakery timezone. Unknown slugs still do not leak tenant data. Demo `/shop` stays available
- Public shop JSON lists customer-facing catalog fields and public location IDs. It does not include bakery IDs, daily capacity, location capacities, recorded item cost, or unlisted items
- Public request receipts omit bakery IDs, location IDs, and customer contact fields. They include the location name
- Photos on a listed item, and the bakery's own picture or logo, can be read from `/api/storefront/[slug]/photos/[id]` while the shop is open. Unlisted or private uploads stay behind workspace sign-in

## Bakery backend

Signed-in owners and managers can:

- Edit shop headline, intro, banner, earliest request date, shop availability dates, seasonal window, pickup and delivery notes, delivery fees, and deposit percent at `/workspace/shop`
- Edit catalog descriptions, categories, occasions, notice labels, fulfillment, shop button text, and whether an item is listed
- Confirm or decline incoming requests, and move waitlisted requests to the request queue when capacity at that location allows
- Mark confirmed requests ready for pickup or delivery, then mark them completed
- Print a production list of confirmed and ready orders for a bakery date, labeled by location and optionally filtered to one location
- Edit per-location daily capacity for catalog items at `/workspace`
- Read local invoices and record deposits received outside DoughForge

Employees can read requests, the production list, invoices, kitchen inventory, and location capacities. They can mark a confirmed order ready. They cannot change shop settings, make other status changes, or change recorded amounts or location capacities. See `Documentation/bakery-approval-and-production.md`, `Documentation/bakery-waitlists-invoices.md`, `Documentation/bakery-recipes-inventory.md`, `Documentation/bakery-multi-location-capacity.md`, and `Documentation/bakery-seasonal-checkout-and-expired-links.md`.

## Routes

- `/shop`, `/shop/[slug]`
- `/site`, `/site/[slug]`
- `/workspace/shop`, `/workspace/site`
- `/api/storefront/[slug]`, `/api/storefront/[slug]/requests`, `/api/storefront/[slug]/photos/[id]`
- `/api/workspace/storefront`, `/api/workspace/requests`, `/api/workspace/requests/[id]`, `/api/workspace/production`
- `/api/workspace/location-capacities`, `/api/workspace/catalog/[id]/locations`
- `/api/workspace/invoices`, `/api/workspace/invoices/[id]/deposit`

## Out of scope

Card payments, Toast or Square checkout, custom domains, live bakery order data, and production deploy. Seasonal request windows stay local and do not take payment.
