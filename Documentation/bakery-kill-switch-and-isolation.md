# Bakery kill switch and isolation review

Experimental local launch-gate work. This does not deploy, change live bakery production systems, or require new credentials.

## Kill switch

A local environment flag can close selected launch surfaces without a production deploy.

Environment name:

- `DOUGHFORGE_KILL_SWITCH`

Leave the name unset or empty for the safe default. In that state, public bakery shops, branded sites, website import, AI context import, analytics intake, new bakery onboarding, the bakery assistant, customer order emails, connections to outside accounts, and early access requests stay available. Early access also needs its own setting before it opens.

Recognized values:

- `public-shop` closes live `/shop/[slug]` reads, photos, and request writes
- `public-sites` closes live `/site/[slug]` reads and photos
- `website-import` closes website import preview and apply, and the website import in Business settings
- `ai-context-import` closes AI context preview and apply
- `analytics-intake` closes `POST /api/analytics/events`
- `new-onboarding` blocks first-time bakery creation. Existing owners can still update their profile
- `assistant` closes the bakery assistant page, chat and confirmations. Proposals waiting for confirmation can't be confirmed while it is closed
- `email` stops customer order emails and demo booking emails. Demos are still booked, and the page says the email wasn’t confirmed. Orders can still be confirmed and marked ready, and the screen says no email will be sent
- `connections` stops connecting, syncing and renewing outside accounts such as Square. Disconnecting still works. See `Documentation/bakery-connections.md`
- `admin-inbox` turns off the site owner's email page. Email still arrives in Resend. See `Documentation/admin-inbox.md`
- `early-access` closes the early access form and refuses new requests. It stops new demo bookings too. The owner can still view, export and delete earlier ones, and unsubscribe links always work. See `Documentation/public-demo-and-early-access.md`
- `password-reset` stops reset emails and new-password links. Signing in still works. See `Documentation/account-password-reset.md`
- `google-places` hides address suggestions and the Google Maps listing. See `Documentation/google-places.md`
- `demo-booking` stops booking, moving and cancelling demos online. The early access form still works, without the demo step. The owner can still manage demos. See `Documentation/demo-booking.md`
- `all`, `1`, `true`, `yes`, or `on` closes every listed surface
- Comma-separated combinations are allowed, for example `public-shop,analytics-intake`

Covered writes fail closed with a local `503` and code `kill_switch`. The message names the closed surface.

These stay available unless a later flag says otherwise:

- Public marketing page `/`
- `/cutter`
- Demo `/shop` and sample `/site`
- Workspace reads, including privacy export and same-bakery restore, so owners can still download and recover bakery data
- Workspace writes that the flag does not cover, such as catalog edits, campaign drafts, kitchen records, and request confirmation

`GET /api/workspace/health` reports `killSwitch.defaultSafe` and the disabled surface names. It does not print environment values.

## Isolation review

`tests/workspace-isolation-review.test.ts` re-checks tenant boundaries across the newer slices:

- Multi-location capacities
- First-party analytics
- Privacy export
- Bakery deletion
- Public shop and site payloads
- Kitchen records
- Waitlists and invoices
- Bakery support and restore preview
- Ads tracking IDs and local ad spend
- AI account context import

The review includes logged-out denial, forged IDs, and cross-bakery reads and writes. Public shop and site JSON still omit bakery IDs, kitchen data, and capacity internals.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-kill-switch.test.ts` covers the safe default, per-surface closing, export remaining available, and public `/`, `/cutter`, and demo `/shop` staying in place.

## Out of scope

Sender verification, paid monitoring, production deploy, Stripe, SMS, ad-platform account connections, custom domains, and live bakery data. Tenant-isolated tracking IDs are in `Documentation/bakery-ads-tracking.md`. Experimental mobile accessibility and the local recovery drill are in `Documentation/bakery-mobile-accessibility-and-recovery.md`.
