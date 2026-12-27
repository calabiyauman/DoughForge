# Campaign approval and production lists

Experimental workspace steps for reviewing drafts and baking confirmed orders. Nothing is posted or billed. A customer is emailed only when someone reviews the email and chooses to send it.

## Campaign approval

- New and generated campaign drafts start as `draft`
- Owners and managers can approve a draft at `POST /api/workspace/campaigns/[id]/approve`
- Employees can write drafts. They cannot approve them
- Editing an approved draft returns it to `draft`, so approval stays explicit
- Approval does not send email, SMS, or social posts

## Request status and pickup confirmation

Owners and managers can move a request through:

- `waitlisted` → `requested` or `declined`
- `requested` → `confirmed` or `declined`
- `confirmed` → `ready` or `declined`
- `ready` → `completed`

Employees can read requests and mark a confirmed order ready. They cannot make any other status change. If someone else changed the order first, the change is refused. Invalid jumps, such as `requested` to `ready`, are rejected.

Confirming an order or marking it ready can also email the customer, if the person making the change chooses to. See [Customer order emails](customer-order-emails.md).

## Production lists

- `/workspace/shop` shows a printable production list for a bakery calendar date
- `GET /api/workspace/production?date=YYYY-MM-DD` returns the same list for a signed-in bakery member
- `locationId` can filter the list to one bakery location. Orders are labeled with their location name
- The list includes `confirmed` and `ready` orders only
- When a kitchen recipe exists, the list also shows scaled ingredient needs and shortfalls
- Confirming an order does not subtract inventory
- Catalog items without a recipe are listed under missing recipes
- Another bakery cannot read the list
- Impossible dates such as `2026-02-31` are rejected
- Recipes, purchases, inventory, and waste are in `Documentation/bakery-recipes-inventory.md`

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-approval-production.test.ts` covers approval roles, edit-after-approve, request transitions, tenant-scoped production lists, and public shop omission of customer names.

## Out of scope

SMS, publishing, payments, and production deploy. Waitlists, invoices, and recorded deposits are in `Documentation/bakery-waitlists-invoices.md`.
