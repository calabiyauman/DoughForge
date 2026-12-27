# Public demo and early access

## December 27, 2026

### Workspace demo (`/demo`)

Visitors try the signed-in workspace with a made-up bakery, Sample Street Bakery. No account is needed.

- **Same screens and rules.** `components/demo/DemoWorkspace.tsx` shows the real order, kitchen, product, campaign, report and sales-import components. They run on `lib/workspace/service.ts` with the in-memory store, all inside the visitor's tab.
- **Temporary.** Changes last until the page is reloaded, closed or reset. Nothing is saved in the browser.
- **Try it:** confirm an order and see the email, mark it ready, record waste, change a price, read a report, check a sample sales file, or confirm an example assistant change.
- **Assistant.** The questions and replies are written in advance and labelled as an example. No AI runs. The proposal and review card use the same code as the real assistant.
- **Connections** shows where each one stands: Square in testing, Toast by file upload, and Google, Facebook and Instagram not available yet. Update `components/demo/DemoWorkspace.tsx` and `components/workspace/OtherConnections.tsx` when that changes.
- **Tour.** Five optional steps. Escape closes it and returns to the button that opened it.

**How it is kept separate.** Workspace components call `useWorkspaceBackend()` (`components/workspace/backend.tsx`) instead of `fetch`. The signed-in pages use the normal routes. The demo supplies `lib/demo/backend.ts`, which answers in the tab and returns "This isn't part of the demo" for anything it doesn't know. There is no demo account and no exception in workspace sign-in. The page still sends a page view, and the early access form sends a request when someone submits it.

`next.config.js` gives browser bundles small stand-ins for the Node modules that `lib/` uses (`lib/demo/browser/`). Servers keep the real modules.

When you add an action to a shared workspace component, add it to `lib/demo/backend.ts` too, or the demo will refuse it.

### Early access requests

The form is on the home page and in the demo. It asks for an email, with name and bakery name optional. The marketing box is separate and starts unticked. After someone joins, a window offers a demo; see [Demo booking](demo-booking.md).

Until it opens, visitors see "Opening soon" and no form. It opens only when all of these are true:

1. `EARLY_ACCESS_ENABLED` is exactly `true`.
2. `EARLY_ACCESS_CONTACT` in `lib/earlyAccess/contact.ts` has an operator name and a valid contact email. They are set to DoughForge and hello@doughforge.com, and visitors see both. The form doesn't mention a company, so it can open before the LLC is approved. Check that the inbox receives mail first: removal requests and demo notices go there.
3. The database settings are in place.
4. `early-access` is not in `DOUGHFORGE_KILL_SWITCH`.

Pages read these when the site is built, so redeploy after a change. The server checks again on every request. Both use `openEarlyAccess()` in `lib/earlyAccess/gate.ts`.

The form doesn't wait for the company or the legal review. It has its own notice (`components/early-access/EarlyAccessNotice.tsx`), folded under "How we use your details" below the button: who collects the details, what and why, the marketing choice, how long they are kept, and the address to email for removal. While `LEGAL` in `lib/legal.ts` has no effective date, the notice calls the privacy page a draft. Update the notice if the form or its storage changes.

**With invite-only sign-up.** The plan for the live site is `SIGNUP_INVITE_ONLY=true` with this form on. Anyone can ask, and only people with an invite link can create an account. Asking creates no account and gives no access. Invite someone from `/admin/rollout`. While both are on, the sign-up and sign-in pages link to `/#early-access`; while the form is closed they don't. [Site admin](site-admin.md) has a table of each combination.

**Marketing consent.** The wording beside the box is:

> Yes, email me early access news, product updates and marketing from DoughForge. I can unsubscribe at any time.

- It lives in `lib/earlyAccess/consent.ts` with a version, now `2026-12-27`. Each agreement saves the version and the time. To change the wording, add a new version and keep the old one, because saved records point to it.
- Only a tick next to a wording in that file counts. Records from the earlier form, which had a plain yes or no, show as "Didn't agree".
- Someone who joined without agreeing can fill in the form again and tick the box.

**Unsubscribing.** Each person has their own signed link to `/unsubscribe`. It's in the marketing list download. Opening it changes nothing; pressing the button does. The page never says whether an address is on the list. The opt-out is saved apart from the request, as a hash of the email with no end date, so it still counts if the request is deleted, sent again or added from another list. Joining again with the box ticked doesn't undo it. `/unsubscribe` works while the form is closed and whatever `DOUGHFORGE_KILL_SWITCH` says. Links are signed with `BETTER_AUTH_SECRET`, so changing that breaks links already sent. The opt-outs themselves aren't affected.

**Requests by email.** At `/admin/early-access`, choose **Unsubscribe** to stop only marketing, or **Delete** to remove the person and their demo history.

**Sending marketing.** DoughForge doesn't send bulk email yet. If you send from another service, download the list again before each email and include each person's own unsubscribe link. US rules also need a postal address in each marketing email.

| Topic | What happens |
| --- | --- |
| Storage | `earlyAccessRequests`, one record per lower-cased email. It is site-wide, so it isn't part of any bakery's export or deletion. |
| Repeat requests | The first answers stay, because emails aren't verified and a stranger could otherwise change them. A repeat can only add marketing agreement, never undo an opt-out. The reply is the same for new and known emails. |
| Kept for | 24 months (`RETENTION_MONTHS`), then MongoDB deletes it. This was 12, which could have ended soon after launch. The form and privacy page read the same number. |
| Limits | 5 an hour per connection and 500 a day in total, counted in the database so all servers share them. IP addresses are stored only as a keyed code. |
| Failure | The visitor is told it couldn't be confirmed. We never say a request was saved unless the database returned it. If the database doesn’t answer, the reply comes within about 8 seconds, before Vercel’s limit. |
| Emails | Joining sends none. Booking a demo does. |

**Viewing requests.** `/admin/early-access` lists and searches requests with their marketing, demo and invite status, and shows counts of home page views, demo opens and completed forms. It's one of the site-owner pages and shares their menu. Only the account IDs in `DOUGHFORGE_OWNER_USER_IDS` can use it; unset means nobody, and everyone else gets a plain 404 from the page and its API. It uses IDs because sign-up doesn't verify emails, so anyone could register yours. To find your ID, sign in and open `/account`. See [Site admin](site-admin.md). The CSV download has only people who agreed to marketing and haven’t unsubscribed. It stops spreadsheets from running cells as formulas, and each download is in the admin log.

**Counting.** Demo opens are ordinary `/demo` page views. A completed form adds one `early_access_requested` event with no personal details. This analytics has no consent prompt: it stores the page, type, time, referring website, campaign tags and kind of device, with no name, IP address or visitor ID. The consent banner covers only the Meta and Google tags on bakery pages.

## Before launch

Checked December 27, 2026, from the code, documentation and local tests. "Unknown" means it can only be seen in an outside account.

| Item | Status | Evidence or next step |
| --- | --- | --- |
| Company formed and legal details added | **Not done** | Name and email are in `lib/legal.ts`; the effective date is blank until the LLC is approved and the text is reviewed. |
| Early access contact and flag | **Not done** | The name and email are filled in. Once the inbox receives mail, set `EARLY_ACCESS_ENABLED=true` in Vercel and redeploy. Until then the home page says "Opening soon" and invited people can still sign up. Check that Vercel has the database settings and that `/api/workspace/health` says the database is `ok`. |
| Demo hours | **Not done** | None are set, so people can only ask for a demo. See [Demo booking](demo-booking.md). |
| Lawyer's review of privacy and terms | **Not done** | Both pages are marked as drafts. The privacy page now covers early access too. |
| Decide who can create accounts | **Decided, not set in Vercel** | Invite-only. Set `SIGNUP_INVITE_ONLY=true` in Vercel and redeploy. Until then `/sign-up` is open to anyone, and emails aren't verified. See [Site admin](site-admin.md) and below. |
| Working OpenAI key | **Done locally** | The replaced local key answered live chats on December 27. The key in Vercel is unknown. |
| ChatKit domain key for the live site | **Unknown** | A key is set locally. Check that it was made for the live domain. |
| Model update before January 14, 2027 | **Done in code, unknown in Vercel** | The default is `gpt-6-luna`. Remove any `OPENAI_MODEL` or `OPENAI_RECIPE_MODEL` setting that names `gpt-4.1-mini` or `gpt-4o-mini`. |
| Test with a real database and a signed-in account | **Partly done** | Sign-up by invite, sign-in and the workspace worked on a throwaway MongoDB server on December 27. The live database hasn’t been tested. |
| Email provider | **Not done** | The code is ready. Demo and password emails need `RESEND_API_KEY` and `AUTH_EMAIL_FROM`. No Resend account or verified sender has been confirmed. |
| Square sandbox run | **Not done** | Tested only with made-up replies. See [Bakery connections](bakery-connections.md). |
| Backups | **Unknown** | The app has only a manual export for each bakery. Check backups in MongoDB Atlas. |
| Monitoring and alerts | **Not done** | There is a support page to look at, but nothing sends an alert. |

**What a stranger can do after signing up:** create a bakery, publish a public shop and site, upload photos, receive order requests with customer details, use the assistant and Recipe Lab if a working OpenAI key is set, and send order emails if Resend is set up. `new-onboarding` in `DOUGHFORGE_KILL_SWITCH` stops new bakeries, not new accounts.

## Sign-in redirect

The sign-in page used to follow any address in `?next=`, so a link could send someone to another site after they signed in. It now goes through `safeNextPath()` in `lib/safeNextPath.ts`, which allows only paths on this site and otherwise uses `/workspace`. Sign-in is the only page that reads `next`; sign-up always goes to onboarding. Use the same function anywhere else that needs it.

Better Auth has a similar option, `callbackURL`. Our pages don't send it, and Better Auth already refuses other sites.

## Tests

- `tests/public-demo.test.ts`: demo actions with the network blocked, what the demo code can import, the browser stand-ins, and that workspace routes still check who is signed in.
- `tests/stores/early-access.test.ts`: the opening rules, the notice, consent versions, unsubscribing, validation, limits across servers, repeat requests, storage failures, owner access and what the export includes.
- `tests/stores/demo-booking.test.ts`: see [Demo booking](demo-booking.md).
- `tests/sign-up-by-invitation.test.ts`: what the sign-up and sign-in pages say with invite-only and early access on or off.
- `tests/sign-in-redirect.test.ts`: allowed and refused `next` addresses, that every page reading `next` uses the check, and Better Auth's `callbackURL`.
