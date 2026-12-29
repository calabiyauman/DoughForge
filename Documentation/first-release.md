# DoughForge first release

The first release is a controlled bakery pilot. Its job is to help a busy baker decide what to offer, prepare a campaign with real product details, and fulfill the resulting requests at the right location. A pilot baker should be able to do this on a phone without a developer. The public demo is a rehearsal. The signed-in workspace is the bakery record.

## The decision before each change

1. Which bakery task becomes easier, and what would the baker do next?
2. Which information comes from the bakery, which is public evidence, and which is sample data?
3. What is saved, who can see or change it, and what happens after refresh or a failed save?
4. Could a customer see a product, link, promise or price that the bakery has not approved?
5. How do we know it worked? Add a regression test or a reproducible pilot check below.

## Product commitments

| Stage | Experience required for the pilot | Evidence to collect |
| --- | --- | --- |
| Discover | Keep demo, sign-in and setup distinct. Browser samples remain separate. A trend shows its source, date and unavailable state. Popularity is not local sales. | Open the home page, demo, Trends and Photos on a phone. Verify an unavailable source and an empty account. |
| Decide | Use sales, seasonality, lead time and bakery-local dates to choose a product and posting window. Show uncertainty when records are sparse. | Compare a new bakery with one using synthetic sales. Check a local midnight and a seasonal cutoff. |
| Create | A baker adds one product, price, original photo and location capacity, then drafts Facebook, Instagram and email copy. Confirm real pickup or delivery details and ordering availability. | Save a product and generate without reloading. Verify copy after signing out and back in. Review each draft for factual claims and truncation. |
| Review | Staff can draft. Managers and owners approve. The baker can revise copy before use. No approval sends a message, publishes a post or charges a card. | Exercise each role, revise a draft and verify which version was approved. Record any manual copy steps. |
| Collect | A request is not a confirmed sale. Enforce dates, item visibility and capacity per location. Keep waitlisted items off production. | Submit the last available slot twice, including simultaneous attempts. Verify one acceptance, waitlisting and no duplicate production. |
| Fulfill | Show due work before marketing. Match orders to pickup or delivery, production quantities, invoices and recorded deposits. | Confirm one order per location, check the bake list and record a simulated deposit. Verify no external payment or notification. |
| Learn | Separate requests, completed sales, cost, ad spend and estimated time saved. Never imply attribution or margin without evidence. | Reconcile a known set of test records. Leave a cost blank and verify the contribution is unavailable. |

## Release decision

A checked item means the stated evidence exists. A green test suite alone does not approve the pilot. Record the commit, environment, date, reviewer and outcome for each open check. Use isolated test records and no real customer information.

- [x] Local browser checks on the preceding build confirmed registration, reload, logout, fresh login and protected workspace redirect. Repeat on the candidate preview.
- [x] Automated checks cover role-aware task priority, closed and seasonal links, delivery-only copy, tenant access, public payloads, capacity, reporting and recovery behavior. See tests/first-release.test.ts and tests/workspace-*.test.ts.
- [ ] Validate the exact preview build with a clean install, scoped test database, app URL and secret. Verify server and middleware behavior, including Edge runtime warnings. Never paste credential values into test notes.
- [ ] Walk the table above with a synthetic Millford and Lakeside bakery. Confirm private uploads and drafts survive fresh login. Use isolated hosting. Shop and site visibility must be reviewed before entering identifying information. Optional sample products may be public.
- [ ] Complete the full flow at narrow phone width and desktop width using keyboard only. Check focus, touch targets, long bakery names, upload retries, loading, empty lists, closed shops and failed saves.
- [ ] Verify a second tenant and each role against the preview. Check consent, retention, export, restore, deletion, availability switches, rollback and operational ownership before real data.
- [ ] Have the pilot baker run one special without coaching. Record time to first usable draft, manual edits, accepted requests, missed pickups, actual sales and contribution where costs are known. Resolve any wrong price, location, access, duplicate order or accidental publish before inviting another bakery.

## Scope after the pilot

Keep owner SMS photo requests, real social publishing, Postmark delivery, Toast synchronization, delivery integrations and card processing gated until each has explicit setup, authorization, failure handling and end-to-end verification. Recommendations and the demo currently require manual handoff to the workspace. Test five external bakeries through fulfillment and reporting before a commercial launch. Revisit this checklist with each change to the product promise.
