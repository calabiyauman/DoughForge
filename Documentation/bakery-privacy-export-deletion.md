# Bakery privacy export, deletion, retention, and consent

Experimental local launch-gate work. This does not change live bakery production systems, a live bakery website, or live customer records. Nothing is sent to Meta, Google, or another ad platform.

## Privacy export

Owners and managers can download a tenant-scoped bakery backup at `GET /api/workspace/export`. The JSON includes:

- Bakery profile, memberships, and locations
- Catalog, photo metadata (including who added each photo and which one is the bakery picture), and imported sales
- Shop requests and waitlisted requests
- Invoices and recorded deposit amounts
- Recipes, ingredients, and inventory events
- Site settings, including shop and site availability dates and the seasonal checkout window
- Bakery tracking IDs and local ad-spend records
- Saved Venmo and Cash App handles and the chat button setting
- Imported AI account context, including conversation excerpts and operational cues
- First-party analytics summary and retained events
- Computed local bakery report for profit, repeat sales, lost orders, local ad spend, and hours-saved estimates

The export stays inside one bakery. It does not include Better Auth session tokens, passwords, environment secrets, photo bytes, or another bakery’s records. Employees cannot export. Connected accounts and their access keys are not in the export either. Synced sales are, marked as coming from Square.

Owners can preview and restore that export into the same bakery at `POST /api/workspace/restore`. Managers can preview. Restore keeps the bakery ID, fails closed for another bakery, requires the shop slug, and never imports secrets. Photo bytes are kept only when they are still stored locally. See `Documentation/bakery-mobile-accessibility-and-recovery.md`.

## Bakery deletion

Only an owner can delete a bakery. The local path is `POST /api/workspace/delete` with `{ confirm: "<shop slug>" }`. The workspace form also requires typing that slug before the delete button is enabled.

Deletion removes that bakery’s local tenant records and memberships. It does not delete Better Auth platform accounts. After deletion, those accounts can still sign in and can onboard a new bakery if they have no remaining membership. Managers, employees, logged-out visitors, and other bakeries cannot delete. A missing or mismatched confirmation fails closed. Deleting one bakery never removes another bakery’s records.

Before deleting or restoring, DoughForge asks each connected service to end its access. If one doesn't confirm, the work still goes ahead and the owner is told to remove access there. A restore disconnects the bakery's accounts, so they must be connected again. See `Documentation/bakery-connections.md`.

## Analytics retention

Local first-party analytics events are kept for **90 days**. Older events are dropped on read and write. Retention applies to bakery events and platform events in the local store. Data is not sent to third parties. See `Documentation/bakery-first-party-analytics.md`.

## Marketing consent

Marketing consent defaults to **denied**. The public consent control stores the choice in local storage, not in an advertising cookie.

- Essential Better Auth cookies may run without marketing consent.
- First-party page views stay cookieless.
- Marketing pixels stay off unless consent is later set to `granted`.
- After consent, a live bakery shop or site may load that bakery’s stored Meta or Google tag.
- DoughForge itself does not set advertising cookies.

## Routes

- `GET /api/workspace/export`
- `POST /api/workspace/restore`
- `POST /api/workspace/delete`
- `/workspace` privacy export link, restore preview, retention note, and owner deletion form
- Public consent control on DoughForge pages

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-privacy-export-deletion.test.ts` covers tenant export contents, employee and cross-bakery denial, owner-only deletion with confirmation, retention pruning, and fail-closed marketing consent.

## Out of scope

Production deploy, custom domains, Stripe, SMS, ad-platform account connections, sender verification, and live bakery data. Tenant-isolated tracking IDs and consent-gated tags are in `Documentation/bakery-ads-tracking.md`. Multi-location capacity remains in `Documentation/bakery-multi-location-capacity.md`. Experimental kill switch and isolation review are in `Documentation/bakery-kill-switch-and-isolation.md`. A local kill switch leaves privacy export and same-bakery restore available so owners can still download and recover bakery data. The local recovery drill is in `Documentation/bakery-mobile-accessibility-and-recovery.md`. Experimental local bakery reporting is in `Documentation/bakery-local-reporting.md`.
