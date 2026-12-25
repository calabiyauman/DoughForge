# DoughForge commercial launch handoff

Start work now on milestone 1. This is a multi-bakery SaaS with Kay & Rose as pilot. Help busy bakers use their own pictures and actual specials to turn seasonal demand into profitable orders. Measure time saved and incremental contribution after costs. Track progress in this file. Future milestones are planning context, not permission for external side effects.

## Working safely

Use a fresh worktree or sibling clone from origin/cursor/doughforge-launch. The original Windows checkout is stale with unrelated tracked and untracked work including a local environment file. Leave it untouched. Never reset, stash, clean, copy secrets, or stage unrelated files. Respect repository instructions. Do not push master, deploy production, send messages, buy services, enable billing, use real customer data, or change Kay & Rose. Document required environment names without values. Use test data and report blockers honestly.

## Baseline

Base master 2b956beb65d40b3f1e307135f14c01d290472e15. Next.js on Vercel project dough-forge. Keep /, /cutter and public/studio.html including #trends operational. The studio uses IndexedDB, sample data, photo uploads, editable templated channel drafts, calendar, simulated nudges, watchlist and manual reservations. Approving does not send. /api/trends returns Wikipedia views and Mastodon hashtag activity for 12 topics. /api/bakery-discovery samples five public feeds. Preserve provenance, dates and unavailable states. These are not local sales or full internet coverage.

## Milestone 1 — implement and test now

- [x] Inspect dependencies and establish baseline build. Record any prior failures. Plan a small change set then implement it.
  - Baseline on `cursor/doughforge-launch`: `npm test` 90 passed / 1 skipped (`DOUGHFORGE_REFERENCE_ROOT` unset), `npm run typecheck` passed, `npm run build` passed with the existing homepage `<img>` lint warning.
- [x] Add a separate authenticated workspace using a maintained Next-compatible auth library and MongoDB Atlas-compatible storage. Use a local test database or fixtures during development. Support sign-in/out, protected routes, account creation, first owner setup and persistent bakery profile. Document provider setup and fail closed when missing.
- [x] Model users, bakeries, memberships (owner, manager, employee), locations and campaigns. Enforce tenant membership and privileges server-side for each resource. Add indexes, validation, safe session handling and secret-free env examples. Keep public demo data separate. Never upload existing browser records automatically.
- [x] Add onboarding for bakery name, timezone, locations, hours, tone and branding. Demonstrate a saved campaign draft available after re-login. Pilot fixture only: Kay & Rose, Johnsonburg and Kane PA, America/New_York.
- [x] Test logged-out denial, cross-bakery read/write denial including forged IDs, role limits, persistence, validation, missing config, demo and cutter regressions. Run relevant tests, type checks and build. Return changes, test results, blockers, branch and next steps for review. No production release.
  - `npm test`: 98 passed, 1 skipped (`DOUGHFORGE_REFERENCE_ROOT` unset). New coverage includes logged-out denial, forged bakery/campaign IDs, employee role limits, persistence, validation, missing config, and public demo/cutter regressions.
  - `npm run typecheck` passed.
  - `npm run build` passed. `/`, `/cutter`, `/sign-in`, and `/sign-up` remain available. `/workspace` is dynamic and fail-closed without workspace env.
  - Blocker: live sign-in and Mongo persistence need `MONGODB_URI`, `MONGODB_DB`, and `BETTER_AUTH_SECRET`. No production release.

## Milestone 1 remaining closeout

- [ ] Run the live demo once workspace env is available: sign up, onboard with the Kay & Rose fixture, save a campaign draft, sign out, sign back in, and confirm the draft is still there.
- [ ] Return changes, test results, blockers, branch, and next steps for review. Do not deploy production.
- [ ] Do not start milestones 2–8 until milestone 1 is reviewed.

## Subsequent milestones in priority order

2. Onboarding under 15 minutes. Product catalog, prices, photos, secure storage, capacity, lead times, goals, voice samples, CSV sales import, monitoring, backup and tenant usage costs.
3. Intelligence. Add approved search and social feeds, seasonal calendar, weather and regional events. Separate viral spikes from seasonal patterns. Show confidence, sources and sample size. Link recommendations to local margins, historical sales and posting windows.
4. Marketing. Generate factual brand-specific Facebook, Instagram and email drafts using original photos, owner feedback and cost caps. Two-way opt-in SMS/MMS for weekly specials, missing prices, location and pickup info. Quiet hours, frequency limits, snooze, opt-out, verified webhooks and explicit approval by default.
5. Distribution. Postmark broadcast vs transactional separation, consent and suppression, Meta publishing, delivery logs, retry safety, attribution, birthdays and reminders. Assess Toast, Square, Pinterest, YouTube, TikTok approvals. Keep manual fallbacks.
6. Free branded websites, custom domains, seasonal checkout and multi-location capacity. Let a bakery import an existing public website or have DoughForge create a branded site. Import reads public pages for name, photos, hours, locations, and menu cues; it does not take over third-party hosting unless the bakery asks. Created sites can later host specials, pickup details, and checkout. Generalize Kay & Rose workflows only with permission. Invoices, deposits, waitlists, pickup confirmation, printable production lists, recipes, ingredient purchases, inventory and waste. Test expired links and duplicate orders.
7. Analytics, Stripe test subscriptions and cancellation, allowances, admin and support tools. Track first-party events on DoughForge and DoughForge-hosted bakery sites: page view, signup, onboarding complete, campaign draft saved, order started, and order completed. Optional Meta Pixel and Google Ads tags, plus server-side conversion events where those platforms support them. Keep each bakery’s tracking IDs isolated. Verify costs before pricing. Track profit, ad spend, repeat sales, lost orders and hours saved. Evaluate delivery and accounting integrations.
8. Launch gates. Privacy, retention, export/deletion, marketing consent, sender verification, mobile accessibility, recovery drills, monitoring, kill switch and isolation review. Essential auth cookies may run without marketing consent. Analytics and advertising cookies wait for consent. Run a Valentine's campaign with Kay & Rose in a controlled pilot, then validate onboarding through paid fulfillment and reporting with five external beta bakeries before commercial rollout.
