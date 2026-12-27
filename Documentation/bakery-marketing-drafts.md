# Bakery marketing drafts (milestone 4)

Experimental workspace drafts for Facebook, Instagram, and email. Generation uses recorded bakery facts only. Nothing is sent, posted, or billed.

## Where it appears

- Workspace: `/workspace` campaign drafts card
- API: `POST /api/workspace/campaigns/generate`
- Approval: `POST /api/workspace/campaigns/[id]/approve`

Signed-in owners, managers, and employees can generate a draft from a catalog item. The draft is saved with the bakery and stays off the public shop. Owners and managers can approve a draft. Approval does not send. See `Documentation/bakery-approval-and-production.md`.

## What the drafts include

- Bakery name, tone, catalog item name, recorded price, description, pickup towns, and lead-time notice
- Shop path only when the item is listed and the storefront is enabled
- Optional owner note from the bakery
- A photo note that says whether an original catalog photo is already stored
- A planning note from the local posting window when recommendations are available
- Local character caps: Facebook 500, Instagram 400, email 800
- A note that the draft was written from the product's details

Recorded item cost stays out of the customer-facing copy. Unlisted items do not get a public shop path.

## Out of scope

SMS/MMS, quiet hours, consent, sending, Meta publishing, paid copy APIs, live Kay & Rose customer lists, and production deploy.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-marketing-drafts.test.ts` covers factual catalog copy, photo notes, tenant isolation, employee generation, unlisted items, and public shop omission of draft text.
