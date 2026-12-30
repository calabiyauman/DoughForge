# Bakery billing, prepaid credits, and spending limits

Local and preview work for GitHub issue 13. This does not deploy, merge GitHub pull requests, or enable live charges. The three base plans stay Cottage, Professional, and Multi-Location. Extra AI use is prepaid in $20 packs of 100 credits. There are no automatic top-ups, no automatic overages, and no Metronome dependency.

The commercial catalog and pack arithmetic came from draft PR #12 (`lib/billing/sandboxCatalog.ts` and `docs/doughforge-hybrid-billing.md`). Planned add-ons stay hidden and cannot be bought.

## What a bakery can do

- Signed-in members can open **Plan and credits** at `/workspace/settings/billing` and `GET /api/workspace/billing`.
- `GET /api/workspace/billing` is a signed-in, headers-based route. It exports `dynamic = 'force-dynamic'` so the production build does not try to prerender it.
- The page shows the current credit period, included credits left, bought credits left, credits used this month, the extra spending limit, and recent credit activity.
- The extra spending limit defaults to $0. Only the bakery owner can raise it, set an optional monthly usage cap, or start a pack checkout.
- Managers and employees can read the page. They cannot change the budget or buy packs.
- Pack checkout is `POST /api/workspace/billing/packs`. Credits are granted only after a signed Stripe webhook confirms payment. Returning from Checkout does not grant credits.
- If the remaining included plus bought credits are low, the page says so. Nothing is charged automatically.

AI credit deductions stay off unless `DOUGHFORGE_CREDIT_METERING` is exactly `true`. Leave that unset until the reservation tests and a sandbox payment pass.

## Credit rules

- Included credits start with a paid subscription period, reset each UTC month from the subscription start day, including on annual plans, and do not roll over. Short months keep the last calendar day.
- Bought credits stay in a separate balance and are used after included credits.
- A server reservation holds credits before AI work. Success captures once. Failure or an abandoned reservation after 15 minutes releases the hold. Retrying the same action ID does not debit twice.
- An optional monthly usage cap can block AI work even when credits remain.
- A refund or dispute reverses the pack credits. If those credits were already spent, the bought balance can go below zero and paid AI stays paused until the balance is settled.

## Checkout and webhooks

Pack checkout uses Stripe sandbox Checkout in payment mode. The spending limit counts paid packs and open checkout attempts in the same credit period. A later limit cut cannot authorize a pending purchase that would exceed the new cap if the new cap is below committed spend; the owner must wait for those attempts to expire or pay.

`POST /api/billing/stripe/webhook` verifies the raw body with `STRIPE_SANDBOX_WEBHOOK_SECRET`, stores each event ID once, and ignores live-mode events. Production `VERCEL_ENV` refuses sandbox keys and webhook secrets.

The older `/sandbox-billing` page from PR #12 still tests plan Checkout and the customer portal. It does not grant workspace access.

## Environment names

Set these only in local or preview environments. Do not commit values.

- `STRIPE_SANDBOX_SECRET_KEY` (test key only)
- `STRIPE_SANDBOX_WEBHOOK_SECRET`
- `STRIPE_SANDBOX_ORIGIN` (HTTPS origin, no trailing slash)
- `SANDBOX_STRIPE_ACCOUNT_ID` (optional; defaults to the sandbox catalog account)
- `STRIPE_SANDBOX_TAX` (exactly `true` only after Tax has a head-office address and registrations)
- `DOUGHFORGE_CREDIT_METERING` (exactly `true` to deduct credits)
- Isolated preview data can use `MONGODB_DB=doughforge_billing_preview`

If the webhook secret, sandbox key, or origin is missing, pack checkout and the webhook fail closed.

## Still later

- Isolated preview auth and database, then a real Stripe sandbox Checkout and signed webhook delivery
- Turning metering on for assistant, Recipe Lab, and other AI actions
- Margin checks from measured provider cost
- Tax registration and a production release review
- Competitor monitoring, extra locations, automated marketing, and advanced intelligence as separate rollouts

See also `Documentation/bakery-workspace.md` and the hybrid billing handoff in `docs/doughforge-hybrid-billing.md`.
