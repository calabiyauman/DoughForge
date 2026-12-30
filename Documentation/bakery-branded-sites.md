# Branded bakery sites and website import

Experimental DoughForge-hosted bakery pages. This does not take over another host, configure a custom domain, or take payment.

## Created sites

- Each onboarded bakery can publish `/site/[slug]` with hours, locations, pickup notes, and listed specials
- `/site` is a sample page that works without sign-in
- The request cart stays at `/shop/[slug]`
- Owners and managers edit the site at `/workspace/site`
- Closing the site hides `/site/[slug]`. Closing the shop leaves the site up and marks ordering closed
- If site availability dates are set, `/site/[slug]` shows a closed or expired state after the until date in the bakery timezone. Unknown slugs still do not leak tenant data. Demo `/site` stays available
- The bakery's picture or logo, if it has one, shows beside its name. It's set on Settings, Bakery profile
- Seasonal listed items appear on the site only during the shop seasonal window
- Public site JSON omits bakery IDs, daily capacity, recorded cost, inventory, and unlisted items

## Website import

- Owners and managers can paste HTML or a public `https` URL
- Import reads name, description, hours cues, location cues, menu headings, and photo URLs
- Preview comes first. Apply updates site copy and adds catalog items that are not already present
- Items without a parsed price stay unlisted until the bakery confirms them
- Import does not change the other website or its hosting
- Private, local, and non-https URLs are rejected, and so are addresses with a port number
- Live bakery pages are not imported automatically

### How the page is read

Since December 27, 2026 this uses the same safe reader as [Business settings](business-settings.md#how-a-website-is-read), with the same address checks, redirect checks, `robots.txt` rule and size limit. The differences:

- It reads one page, in up to 8 seconds, plus the site's `robots.txt`. Pages over 512,000 characters are still refused.
- Preview and Apply each read the page, so each uses a try. The tries are shared with Business settings: 6 in 10 minutes and 30 a day per person, 40 a day per bakery. Pasted HTML doesn't use any.
- Pages on Facebook, Instagram, Google, Etsy and similar services aren't opened. Paste the HTML instead.
- Photo addresses are listed in the preview data only. DoughForge doesn't download them.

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

`tests/workspace-branded-sites.test.ts` covers HTML parsing, private URL rejection, public site omission of tenant internals, closed site and shop links, import apply, role limits, and duplicate order rejection. `tests/business-import-website.test.ts` covers reading a page: private networks, redirects, `robots.txt`, file types, limits and hostile pages. Seasonal windows and expired public links are in `Documentation/bakery-seasonal-checkout-and-expired-links.md`.

## Out of scope

Custom domains, card payments, ads tracking, live bakery hosting changes, and production deploy. Seasonal request checkout stays local and does not take payment.

## Chat button

Open sites show a [Messenger chat button](shop-messenger-chat.md) when the bakery's Facebook Page has messaging on.
