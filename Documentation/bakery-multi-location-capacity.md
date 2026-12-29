# Multi-location daily capacity

Experimental local workspace support for bakeries with more than one location. This does not change live bakery production systems or a live bakery website.

## What this adds

- Each catalog item keeps `dailyCapacity` as the default and stores a per-location daily capacity map
- Existing items inherit the previous daily capacity at every current location
- Public shop requests include a location when the bakery has more than one location
- Capacity checks, waitlists, and waitlist promotion use the request location
- Production lists label each order with its location and can filter to one location
- Owners and managers can edit location capacities. Employees can read them. Other bakeries cannot read or write them

A capacity of `0` still means the item is not capped at that location.

Requests that would exceed remaining capacity for that item, date, and location are waitlisted. Waitlisted and declined requests do not reserve capacity. `requested`, `confirmed`, `ready`, and `completed` requests reserve capacity only at their location.

If a bakery has one location, the shop uses that location even when the request omits `locationId`.

## Public shop

`/shop/[slug]` lists public location IDs with name, city, and region so a customer can choose pickup or delivery location. Public shop JSON still omits bakery IDs, daily capacity, recorded cost, unlisted items, and kitchen data.

Public request receipts include the location name. They omit bakery IDs, location IDs, and customer contact fields.

The sample `/shop` demo also shows two locations. Demo requests stay on the page and are not stored.

## Workspace

- `/workspace` catalog form edits default daily capacity and each location’s daily capacity
- `/workspace/shop` shows request locations, and the production list can filter by location
- `GET /api/workspace/location-capacities` returns location capacities for a signed-in bakery member
- `PATCH /api/workspace/catalog/[id]/locations` updates one item’s location capacities
- `GET /api/workspace/production?date=YYYY-MM-DD&locationId=` filters the production list

Saving the bakery profile keeps location IDs when name, city, and region stay the same, so stored capacities stay attached.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-multi-location-capacity.test.ts` covers default capacities, required locations, per-location waitlists, production-list filters, role limits, tenant isolation, and public payload omissions.

## Out of scope

Payments, SMS, custom domains, live bakery order data, and production deploy.
