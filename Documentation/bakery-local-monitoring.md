# Bakery local launch monitoring and support

Experimental local monitoring for DoughForge. This slice does not use paid vendors, Stripe allowances, admin billing, or production deploy. Checks stay inside the signed-in bakery workspace.

## Where it appears

- Workspace home card: `/workspace`
- Bakery support page: `/workspace/support`
- Bakery read: `GET /api/workspace/support`
- Secret-free health: `GET /api/workspace/health`

Owners, managers, and employees can read the support view, matching other workspace reads. Other bakeries cannot. Logged-out visitors cannot. Public `/`, `/shop`, `/shop/[slug]`, and `/site/[slug]` do not include support checks, waitlist internals, or bakery IDs.

## Health checks

`GET /api/workspace/health` stays fail-closed when workspace config is missing. It reports:

- whether required workspace names are set
- Mongo reachability
- local kill-switch default/disabled surfaces
- analytics intake status
- analytics retention days
- public demo `/shop` availability
- on-demand export mode
- local restore mode

The health payload lists missing environment **names** when config is absent. It does not print environment values, Mongo URIs, or auth secrets.

## Support checks

The signed-in support view lists:

- workspace configured
- Mongo reachable
- kill switch default or disabled surfaces
- this bakery’s public shop availability
- this bakery’s public site availability
- analytics intake status
- last backup and privacy-export availability (on-demand local export)
- local restore availability
- analytics retention window (90 days)

Usage counts on the same view include catalog items, requests, and waitlists, plus campaign drafts, sales rows, and photos already shown in workspace usage.

## Isolation and fail-closed behavior

- Support reads are tenant-scoped to the signed-in member’s bakery.
- Forged `bakeryId` values fail closed.
- If `MONGODB_URI`, `MONGODB_DB`, or `BETTER_AUTH_SECRET` is missing, workspace health and support APIs fail closed. `/` and `/shop` keep working.
- Kill switch can close public shop, public site, and analytics intake without a production deploy. Workspace support reads remain available so members can see the closed state.
- Employees can see that export and restore exist. Download stays owner/manager, and applying restore stays owner-only.

## Out of scope

Paid monitoring vendors, Stripe allowances, admin billing, SMS, ad-platform account connections, custom domains, production deploy, and live Kay & Rose data. Tenant-isolated tracking IDs are in `Documentation/bakery-ads-tracking.md`.
