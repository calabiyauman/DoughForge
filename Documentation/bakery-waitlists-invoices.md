# Waitlists, invoices, and recorded deposits

Experimental workspace bookkeeping for bakery requests. DoughForge does not send invoices, charge cards, or collect deposits.

## Waitlists

- If a request would exceed remaining daily capacity for a listed item on that bakery date and location, the request is saved as `waitlisted`
- Waitlisted and declined requests do not reserve capacity
- `requested`, `confirmed`, `ready`, and `completed` requests do reserve capacity at their location
- Duplicate pending `requested` or `waitlisted` matches from the same email, date, fulfillment, location, and items are rejected
- Owners and managers can move a waitlisted request to `requested` when remaining capacity at that location fits, or decline it
- Declining a reserved request frees capacity at that location and automatically moves the oldest waitlisted requests for that date to `requested` when they now fit their location
- If someone else changes a waitlisted request at the same moment, the automatic move skips it
- Waitlisted orders stay off the production list until they are confirmed
- The [assistant](workspace-assistant.md) can propose these moves for owners and managers, with the same rules

The public shop tells the customer when a request is waitlisted. No payment is taken.

## Invoices

Confirming a request creates one local invoice for that bakery:

- total is subtotal plus delivery fee
- deposit due is `round(total * depositPercent / 100)`
- default deposit percent is `0`
- owners and managers set deposit percent from 0 to 100 on `/workspace/shop`
- declining a confirmed request voids the invoice

Employees can read invoices. They cannot record amounts.

## Recorded deposits

`POST /api/workspace/invoices/[id]/deposit` records an amount the bakery already received outside DoughForge. The amount must be a positive integer that does not exceed the remaining balance.

Statuses:

- `open`
- `deposit_recorded` when a required deposit is fully recorded
- `recorded_paid` when the recorded amount covers the invoice total
- `void`

Owners and managers can copy [Venmo and Cash App links](venmo-cash-app-payments.md) for the amount due on an invoice. Opening a link records nothing.

## Routes

- `/workspace/shop`
- `/api/workspace/invoices`
- `/api/workspace/invoices/[id]/deposit`

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-waitlist-invoices.test.ts` covers waitlisting, capacity release, invoice creation, recorded deposits, voiding, and role limits.

## Out of scope

Card charges, Stripe, sending invoices, SMS, live bakery order data, and production deploy.
