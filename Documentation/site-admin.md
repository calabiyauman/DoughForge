# Site admin

The private area at `/admin` where DoughForge's owner looks after accounts, bakeries, the early-access rollout and page views. It is separate from the bakery workspace, and no bakery role gives access to it.

## Getting in

1. Sign in at `/sign-in?next=/account`. The `/account` page shows only your own name, email and account ID. The workspace Support page links to it too.
2. Copy the account ID.
3. Put it in `DOUGHFORGE_OWNER_USER_IDS`. Locally that can go in `.env` or `.env.development.local`; if it's in both, the second one wins under `npm run dev`. On Vercel it's the project's environment variables. Separate several IDs with commas.
4. Restart the local server, or redeploy.
5. Open `/admin`. If you're signed out it says "not found", so sign in first at `/sign-in?next=/admin`.

An account ID belongs to the database it was created in. If the local and live sites use the same database, your ID is the same on both. If they use different ones, each has its own. Which of these applies here hasn't been confirmed, so open `/account` on each site and check. The setting holds IDs, not emails, because sign-up doesn't verify email addresses. If it's empty, nobody has access.

## Pages

| Page | What it does |
| --- | --- |
| `/admin` | Totals, and a list of things that need attention |
| `/admin/accounts` | Search people. Suspend, reactivate, or sign out everywhere |
| `/admin/bakeries` | Search bakeries. Each one shows people, services, counts, AI use, budget and private notes. Suspend or reactivate |
| `/admin/rollout` | Invite someone, early-access status and invite links |
| `/admin/early-access` | The request list with search, confirmation email, marketing choice, demo and invite status. Send the confirmation again, unsubscribe or delete someone, and download the marketing list. See `public-demo-and-early-access.md` |
| `/admin/demos` | Demos waiting for a time, coming up and past. Hours and settings are at `/admin/demos/hours`. See `demo-booking.md` |
| `/admin/inbox` | Email. Built separately |
| `/admin/analytics` | Page views |
| `/admin/audit` | Every change made here |

Not included: signing in as someone else, deleting accounts, and anything showing passwords, tokens, customers, order contents or chats.

## How access is checked

- Every page, `POST /api/admin/actions` and the marketing list download check for the owner on the server themselves. Everyone else gets a plain 404, with a page title that doesn't name the page.
- Changes must come from DoughForge's own pages, as JSON under 16 KB.
- Suspending, reactivating and signing out everywhere need a reason and the owner's password again. Better Auth checks the password. Five wrong ones block these actions for up to 15 minutes.
- Pages and answers are never cached, indexed or shown inside another site.

## Suspending an account

- It works from the next request. Every session is deleted, and a separate `accountAccess` record is checked each time anyone uses a session, so a session that survived is refused too.
- Sign-in says the account is suspended. Pages go to sign-in and APIs answer 401, including the assistant and the Square connection.
- The person's bakery stays open for its other members.
- You can't suspend yourself or another listed owner.
- If the record can't be read, the request fails. Nobody is let in by mistake.

Better Auth's five-minute session cookie cache is off, because a cached copy would outlive a suspension. Each signed-in request now reads the session and this record from the database.

## Suspending a bakery

- Its team sees "This bakery is paused". Its APIs answer 403 with the code `bakery_suspended`, including the assistant and connections.
- Its public shop, website and photos show as not found, and new orders are refused, because nobody could answer them. Customers with open orders aren't told.
- Nothing is deleted, and the shop's own settings are kept, so reactivating puts everything back.
- Its owner can't get round it by restoring a backup or setting up another bakery.
- Someone in two bakeries sees the pause if the paused one is the bakery their workspace opens.
- The scheduled job still renews its Square access, so the connection works after reactivation.

## AI budget

A bakery's own monthly amount is saved in `bakeryControls` and is enforced. Before each assistant message, `takeTurn` in `lib/assistant/mongo.ts` reads it with `bakeryBudgetUsd` and compares it with that month's estimated cost. A bakery with no amount of its own uses `ASSISTANT_BAKERY_MONTHLY_BUDGET_USD`. Once the budget is used up, new messages are refused until the 1st (UTC); saved chats still open. If the budget can't be read, the message isn't sent. See [Cost and limits](workspace-assistant.md#cost-and-limits).

If that check is ever removed, set `AI_BUDGET_ENFORCED` in `lib/admin/budget.ts` to `false`, so the bakery page says the amount isn't enforced.

AI cost is our estimate for the bakery assistant only. It leaves out Recipe Lab and the cookie-cutter shape generator.

## Rollout and invites

- **Invite someone** takes a name, bakery and email and makes a link. The person doesn't need an early-access request. If they have one, the link goes with it. If the email already has an account, no link is made, here or from a request, because they can just sign in.
- Someone invited this way is listed as "Invited by you". **Remove** deletes their details and stops an unused link. Their account, if they made one, stays.
- If they later ask for early access themselves, they're still listed once, now as a request. The status and link carry over, and deleting the request removes them completely.
- Each request is new, invited, joined or declined. This is stored apart from the request, under a hash of the email.
- An invite link makes one account and lasts 14 days. Only a hash of it is stored, so it's shown once. A new link replaces the last unused one. Declining, or setting back to new, stops it.
- Links aren't tied to an email address: anyone with the link can use it once. DoughForge doesn't send them.
- Deleting a request removes its status, its unused link and the person’s demo history. If they have a demo coming up, cancel it first, so they’re told.
- `SIGNUP_INVITE_ONLY=true` makes sign-up need a link, enforced on the server. The link is checked before the email is looked up, so without a working one the answer is the same whether or not the email has an account. Someone with a working link is still told if their email is taken, and can use the link with another. Existing accounts can still sign in. Any other value, or none, leaves sign-up open as it is today.

### Invite-only with early access

The two settings are separate. Joining the early-access list never creates an account or an invite; only a link you create does.

| `SIGNUP_INVITE_ONLY` | `EARLY_ACCESS_ENABLED` | Landing page | `/sign-up` without a working link | Sign-in page |
| --- | --- | --- | --- | --- |
| `true` | `true` | Request form | Says accounts are by invitation, with a button to the form and a sign-in link | Links to the form |
| `true` | unset | "Opening soon" | Says accounts are by invitation and to ask the sender for a new link. Doesn't mention the form | Says new accounts are by invitation |
| unset | either | Form or "Opening soon" | The usual sign-up form | "Create one" |

- A missing, cut-short, expired or used link gets the same page, with the reason. A working link shows the sign-up form in every case.
- The second row lets you invite people while the public form stays closed.
- These pages read the settings when the site is built, so redeploy after changing either one. The server checks both again on every request. If you add `early-access` to `DOUGHFORGE_KILL_SWITCH`, redeploy so the links to the form go too.

## Page views

- Each new view saves the page, the day and time, the referring website's name, the kind of device and any `utm_source`, `utm_medium` and `utm_campaign`. See `bakery-first-party-analytics.md`.
- Not saved: IP addresses, full browser details, full referring links, other parts of the address, or any visitor ID. So there's no count of people.
- Known bots, `/admin` and the owner's own visits are left out. Opening any admin page marks that browser as the owner's. A new browser counts until then.
- Counted: home, demo, sign-up, sign-in, privacy, terms, cookie cutter, Recipe Lab, shops, bakery websites and the workspace. They use `FirstPartyAnalyticsBeacon`. Views from before the Studio closed on December 27, 2026 are kept and show as "Studio (closed)".
- The steps from home page to finished bakery are totals. They aren't linked to people, so they aren't a conversion rate.
- There's no limit on how many views one visitor can send, so someone determined could inflate the numbers.

## Records

| Collection | Holds | Kept |
| --- | --- | --- |
| `accountAccess` | Suspended or not | Until changed |
| `bakeryControls`, `bakeryNotes` | Suspension, budget, private notes | Until the bakery is deleted |
| `earlyAccessRollout` | Request or invite status | As long as the request or invited person |
| `invitedPeople` | Name, email and bakery of people invited without a request | 24 months, or until removed |
| `signupInvites` | Hashed invite links | As long as the request, or until the link expires if that's later |
| `adminAudit` | Who, what, target, reason, time and outcome | 24 months |
| `marketingOptOuts` | A hash of each unsubscribed email, and when | No end date |
| `demos`, `demoSettings` | Demo bookings and requests, and your hours | 12 months after the demo or request; settings until changed |
| `adminLimits` | Password tries | 15 minutes |

The admin log is only ever added to. An entry is saved before each change, so a change that can't be logged doesn't happen. It stores IDs, and names are looked up when it's shown. Reasons are kept as typed, so leave customer details out of them.

## Inviting a first tester

1. Deploy this version. In Vercel, set `DOUGHFORGE_OWNER_USER_IDS` to your account ID from `/account` on the live site and `SIGNUP_INVITE_ONLY` to `true`, then redeploy. `BETTER_AUTH_URL` must be the live address, because links start with it.
2. Sign in at `/sign-in?next=/admin/rollout`. The page should say sign-up is invite-only.
3. Fill in **Invite someone**, or choose **Create an invite link** beside an early-access request, then copy the link. It's shown once.
4. Send it yourself. They open it, create an account and set up their bakery.
5. Rollout then shows them as Joined.

Leave `new-onboarding` out of `DOUGHFORGE_KILL_SWITCH`, or they can sign up but not set up a bakery. Forgotten passwords can only be reset if email is set up. See `account-password-reset.md`.

## Two-factor sign-in

Practical as the next step. The installed Better Auth version includes authenticator-app codes and backup codes, so no new package is needed. It needs a setup page and a code step at sign-in. Better Auth's own admin plugin wasn't used: it adds an admin role in the database and signing in as other people.

## Tests

`tests/stores/admin.test.ts` covers access, other sites, passwords, suspension, invites from the form to a finished bakery, invite-only together with early access, someone who is both invited and on the list, that a refused sign-up doesn't show whether an account exists, budgets, the log and private details. `tests/sign-up-by-invitation.test.ts` covers what the sign-up and sign-in pages say in each state. `tests/stores/page-views.test.ts` covers bots, saved details, the Studio script and date ranges.
