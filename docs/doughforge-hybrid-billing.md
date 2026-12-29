# DoughForge hybrid billing implementation handoff

Status: Stripe sandbox catalog verified; billing preview only; no live charges enabled.
Owner: DoughForge. Branch: `codex/doughforge-sandbox-billing`. Existing draft PR #12.
The earlier billing preview branch remains separate from production. Do not merge or deploy to production until the release gates below pass.

## Approved commercial model

| Plan | Monthly | Annual | Monthly included AI credits |
| --- | ---: | ---: | ---: |
| Cottage | $79 | $790 | 200 |
| Professional | $179 | $1,790 | 600 |
| Multi-Location | $299 | $2,990 | 1,200 |

Exact action costs and Stripe sandbox IDs are maintained in `lib/billing/sandboxCatalog.ts` (pricing revision hybrid_v1). Routine recipe costing, dashboard access, business records, inventory and manual management remain unmetered. Meter only completed AI work. Identify each action at a server-side boundary. Do not price provider tokens directly for bakery owners.

| Additional item | Price |
| --- | ---: |
| 100 AI credits | $20 one-time |
| Automated competitor monitoring | $29/month |
| Additional bakery location | $49/month |
| Automated marketing campaigns | $49/month |
| Advanced market intelligence | $79/month |

Launch decision: prepaid 100-credit packs only; no automatic top-ups, no automatic overages, no Metronome dependency. All five additional catalog entries are planned sandbox items. Do not enable paid purchase paths for unimplemented features. The quote function estimates whole packs needed and the purchase quote checks the selected spending cap. The default extra spending cap is $0; only an authorized workspace owner can raise it and then explicitly confirm a purchase. Keep included and purchased credit balances separate. The optional monthly usage cap can block an AI operation even when credits remain.

## Workstream 1 — Billing foundations (first)

- Use branch-scoped Vercel Preview settings and isolated MongoDB credentials. The test database is `doughforge_billing_preview`. Set the restricted database URI as `MONGODB_URI`. Preview Stripe key is `STRIPE_SANDBOX_SECRET_KEY`; keep live keys out of this branch. Verify the Stripe account matches `SANDBOX_STRIPE_ACCOUNT_ID`.
- Bind Stripe customers and subscriptions to the authorized bakery workspace, not an arbitrary user-supplied ID. Require an authorized workspace owner for billing changes. Enforce actual paid plan entitlements on the server. Keep existing Checkout and portal flows.
- Introduce signed, raw-body Stripe webhook validation with a branch-only signing secret. Resolve Stripe IDs to workspace records; idempotently reconcile Checkout completion and asynchronous success, subscription creation/update/delete, paid/failed invoices, refunds, disputes and Early Fraud Warnings; use Stripe objects as the payment source of truth. Never grant access merely from the success redirect. Use a durable event inbox and retry/reconciliation path.
- Before checkout goes live, verify the chosen tax treatment with Stripe Tax, record the business head-office address and registrations, and configure suitable product tax categories. Current sandbox tax has no head-office address or registration.

## Workstream 2 — Credit accounting and purchase fulfillment

- Server-owned wallet per workspace with included and purchased balances; use an append-only usage/grant/reversal ledger and durable unique identifiers. Record pricing revision, action category, provider cost and workspace; do not store sensitive prompt content or customer PII in meter events. No trust in client-supplied credit cost, balance or payment status.
- Credit event ID comes from the durable action/job ID. Atomically reserve available credits before calling AI (use MongoDB transactions or compare-and-set with version plus durable reservations); capture once on successful fulfillment, release on terminal failure or cancellation. Recover abandoned reservations. Retry must not debit twice. Test concurrency and failures; enforce spending limit in the server before executing an action.
- Included credits start at the beginning of an eligible paid subscription credit period, reset monthly even on an annual plan, and do not roll over. Proposed: use subscription start day and UTC monthly anniversaries, preserving anchor across short months; explicit rules for upgrades/downgrades and proration need product review. Purchased credits retain a separate balance and are consumed after monthly included credits. Proposed purchased credits carry forward, subject to a published expiration/refund policy.
- Implement the $20 one-time Checkout credit pack only after Stripe has confirmed successful payment. Confirm price ID, quantity, account, currency and amount from Stripe; ensure the checkout belongs to the authorized workspace. Idempotently grant exactly 100 credits per paid pack (with positive bounded quantity). On refunds or chargebacks reverse eligible credits and handle prior consumption with a clearly documented suspension/negative-balance policy. Never rely on the return URL to grant credits.
- Reserve the full checkout amount against the extra-spending cap, including paid purchases and outstanding checkout attempts in the same credit period. Use atomic compare-and-set, release expired/failed attempts, reconcile late webhook delivery, and ensure changing the limit cannot authorize a pending purchase outside the cap. Never auto-recharge. When tax becomes active, ensure total including tax fits the cap before charging.
- Make the dashboard show current period, remaining included and purchased credits, recent activity, low balance alerts, and clear price/budget information before paid activity. Metering stays off until the above tests pass.

## Workstream 3 — Future option only: optional postpaid metered overages

Stripe's documented new usage-billing integration pattern is Metronome with existing Stripe subscriptions. Keep the existing flat tiers, Checkout, and customer portal; only the optional usage component would move to Metronome. The current launch model is prepaid packs; do not integrate or enable a postpaid engine now. The equivalent pack unit price is $0.20 per credit, but customers buy whole 100-credit packs. No Metronome account or API credential is currently connected. Revisit optional metered overages only if explicitly approved in a later rollout. Follow current official docs:
- https://docs.stripe.com/billing/how-metronome-works-with-stripe
- https://docs.stripe.com/billing/set-up-metronome-with-stripe
- https://docs.metronome.com/

If separately approved and connected in the future, implement consumption events with durable idempotency keys, a usage-only rate card, workspace Stripe customer mapping, paid subscription windows, monthly included-credit treatment and spending caps. Do not submit credits covered by allowance or purchased balance as billable overage. Test no overage below limit, exact cents, retries, invoice reconciliation, failed payments, cap and opt-out changes. Ensure annual base billing and monthly usage do not conflict.

## Workstream 4 — Add-on features (separate rollout tickets)

- Competitor monitoring: scheduled competitor watchlists, comparisons and alerts at an agreed frequency. Differentiate from manual competitor research already included in plans.
- Additional bakery location: enforce workspace/location entitlements; confirm included location counts per plan and billing/proration policy before enabling purchases.
- Automated marketing: campaign scheduling and reporting, user-approved external publishing. Do not charge again for standard manual campaign creation.
- Advanced market intelligence: define the advanced dataset/report limits and differentiate from current included research before selling.
- Each add-on must have scoped server-side authorization, a paid subscription item lifecycle, cancellation behavior, a feature flag, and testing. Confirm annual-plan add-on billing cadence and upgrade/downgrade rules.

## Release acceptance

1. Preview preflight verifies 11 active sandbox prices and correct amounts/intervals; plan metadata lists allowance.
2. Test actual signup, login, subscription Checkout, portal, renewal, cancellation, and signed webhook delivery against isolated data/Stripe sandbox.
3. Concurrent AI actions cannot overspend. Retried successes are charged once; failed work spends no credits. Insufficient credits blocks paid action.
4. Monthly allowance resets accurately across monthly and annual plans, including month ends. Paid packs grant only after verified payment, never twice; refunds reconciled.
5. Credit calculations use integer cents. Verify provider cost and contribution margin by action category using measured requests. Revise the credit schedule before general availability if needed.
6. Test workspace isolation, authentication, rights, payment event replay, tax configuration, payment recovery, permission checks, accessible UI and budget alerts.
7. Production release requires separate approval, environment-specific price IDs, production secrets configured securely, correct tax registrations and validated release tests. No live Stripe objects created as part of this sandbox rollout.
