# Branded bakery sites and website import

Experimental DoughForge-hosted bakery pages. This does not take over another host, configure a custom domain, or take payment.

## Created sites

- Each onboarded bakery can publish `/site/[slug]` with hours, locations, pickup notes, and listed specials
- `/site` is a sample page that works without sign-in
- The request cart stays at `/shop/[slug]`
- Owners and managers edit the site at `/workspace/site`
- Closing the site hides `/site/[slug]`. Closing the shop leaves the site up and marks ordering closed
- If site availability dates are set, `/site/[slug]` shows a closed or expired state after the until date in the bakery timezone. Unknown slugs still do not leak tenant data. Demo `/site` stays available
- Seasonal listed items appear on the site only during the shop seasonal window
- Public site JSON omits bakery IDs, daily capacity, recorded cost, inventory, and unlisted items

## Website import

- Owners and managers can paste HTML or a public `https` URL
- Import reads name, description, hours cues, location cues, menu headings, and photo URLs
- Preview comes first. Apply updates site copy and adds catalog items that are not already present
- Items without a parsed price stay unlisted until the bakery confirms them
- Import does not change the other website or its hosting
- Private, local, and non-https URLs are rejected
- Kay & Rose live pages are not imported automatically

## Routes

- `/site`, `/site/[slug]`
- `/workspace/site`
- `/api/site/[slug]`, `/api/site/[slug]/photos/[id]`
- `PATCH /api/workspace/site`
- `POST /api/workspace/site/import`
- `POST /api/workspace/site/import/apply`

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-branded-sites.test.ts` covers HTML parsing, private URL rejection, public site omission of tenant internals, closed site and shop links, import apply, role limits, and duplicate order rejection. Seasonal windows and expired public links are in `Documentation/bakery-seasonal-checkout-and-expired-links.md`.

## Out of scope

Custom domains, card payments, ads tracking, live Kay & Rose hosting changes, and production deploy. Seasonal request checkout stays local and does not take payment.
