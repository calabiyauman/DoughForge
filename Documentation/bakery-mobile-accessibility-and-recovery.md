# Bakery mobile accessibility and local recovery drill

Experimental local launch-gate work. This does not change live bakery production systems, a live bakery website, or live customer records. Nothing is deployed, sent, or billed.

## Mobile accessibility pass

Public DoughForge pages that bakers and customers actually use now share a small accessibility pass:

- `/`
- `/shop` and `/shop/[slug]` when reachable
- `/site` and `/site/[slug]` when reachable
- `/sign-in` and `/sign-up`
- Fail-closed `/workspace` redirect or unavailable screen

The pass keeps the existing DoughForge design-system tokens. It does not redesign the product and does not add accessibility tooling.

What changed:

- A skip link jumps to `#main-content`
- Visible `:focus-visible` outlines use the brand blue `#354edb`
- Inputs keep visible labels
- Tap targets are at least 44px on the covered public controls
- Pages clip horizontal overflow, including around a 375px viewport
- Shop cart, request form, and the marketing consent control stay keyboard usable
- Contrast continues to use cream `#fbfaf6`, text `#202435`, muted `#515665`, and CTA `#344ddb`

## Local recovery drill

Owners and managers already download a tenant-scoped bakery JSON export. This slice adds a local restore path for that same bakery:

- `POST /api/workspace/restore` with `{ dryRun: true, export }` previews what would be restored
- Owners can apply the restore with `{ dryRun: false, confirm: "<shop slug>", export }`
- `/workspace` shows the preview and restore form for owners and managers

Restore rules:

- Restore writes only into the signed-in bakery tenant and keeps that bakery ID
- A backup from another bakery fails closed
- Managers can preview; only the owner can apply a restore
- Employees, logged-out visitors, and other bakeries cannot preview or restore
- Confirmation must match the current shop slug
- Secret-like keys such as passwords, tokens, cookies, and session fields are stripped and never imported
- Photo bytes are not in the export. Restore keeps photo bytes only when they are still stored locally
- The local kill switch does not close restore, matching privacy export, so an owner can recover bakery records

This is a local drill with test data. It is not a paid backup service and does not restore Better Auth accounts.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-mobile-accessibility.test.ts` checks skip link, main landmark, labels, tap-target CSS, and keyboard consent copy.

`tests/workspace-recovery-restore.test.ts` checks in-memory export round-trip, same-tenant restore, photo-byte retention, preview without writes, role limits, cross-bakery denial, confirmation, and secret stripping.

## Out of scope

Sender verification, paid monitoring, production deploy, Stripe, SMS, ad-platform account connections, custom domains, and live bakery data. Privacy export and deletion remain in `Documentation/bakery-privacy-export-deletion.md`. The kill switch remains in `Documentation/bakery-kill-switch-and-isolation.md`. Tenant-isolated tracking IDs are in `Documentation/bakery-ads-tracking.md`.
