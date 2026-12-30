# Public demo and early access

## December 30, 2026

The demo inbox has sample [Venmo and Cash App links](venmo-cash-app-payments.md) that point to `example.com`. The [chat button](shop-messenger-chat.md) on the sample shop and site opens the demo inbox.

The early access form asks for an email and an optional bakery name. The name field is gone from the form. The server still accepts a name, and earlier records keep theirs. After joining, people see "You're on the list. We'll email you when your spot opens." The demo window repeats it. Confirmations always come from `DoughForge <hello@doughforge.com>`.

**Campaign tags.** `utm_source`, `utm_medium`, `utm_campaign`, `utm_term` and `utm_content` are saved with the request as `utm` (`lib/earlyAccess/utm.ts`).

- They are read on `/`, `/about`, `/demo`, `/shop`, `/site`, `/cutter`, `/recipe-lab`, `/sign-in` and `/sign-up`, and kept in the tab's session storage so they survive a visit to another page. A later tagged link replaces the whole set. Real bakery shops and sites and the legal pages don't collect them.
- The server cleans them again. Each is cut to 100 characters, markup and control characters are removed, and a tag containing `@` is dropped. A bad tag never stops someone joining.
- Only the first request's tags are kept. They expire and are deleted with the request, and they aren't sent to Meta or put in the email.
- `/admin/early-access` shows and searches them, and the CSV download has a column for each.
- `/privacy` doesn't yet say these are saved with a request. See [Decide before launch](landing-page.md#decide-before-launch).

Orders → Inbox is in the demo. It shows made-up Messenger and Instagram conversations. Visitors can open a thread, tap a suggestion above the reply box or type a reply, then **Send**. They can also take over, create a sample order, and delete a conversation. After **Send**, the sample thread and conversation list update in that tab. Nothing is sent to Facebook, Instagram or a customer, and the demo never connects a Page or invents a new inbound Facebook message. Suggested replies are written for the sample bakery. They do not call OpenAI.

## December 28, 2026

The home page and `/about` point independent bakers to the DoughForge story and the early-access form. Optional landing-page Meta measurement is described in `Documentation/landing-page.md`. Early-access form fields still stay off Meta.

The demo assistant and Recipe Lab answer with the same OpenAI models as the signed-in app, using only the made-up Sample Street Bakery. A change still waits for the review card. If the model is unavailable, the earlier sample replies and sample recipe are used. Each visitor can ask a limited number of questions an hour. The demo banner text was removed; Take the tour and Reset demo stay. The sample week now shows more completed DoughForge orders and higher imported sales, and the report still adds up.

## December 27, 2026

### Workspace demo (`/demo`)

Visitors try the signed-in workspace with a made-up bakery, Sample Street Bakery. No account is needed. It is the only demo: the Studio closed on December 27, 2026, and its links lead here. See [Where the Studio went](workspace-layout.md#where-the-studio-went).

- **Same screens and rules.** `components/demo/DemoWorkspace.tsx` uses the same menu, tabs and page names as the workspace, and shows the real order, inbox, kitchen, product, cookie cutter, Recipe Lab, campaign, calendar, photo, trends, report and sales-import components. They run on `lib/workspace/service.ts` with the in-memory store, all inside the visitor's tab.
- **Temporary.** Changes last until the page is reloaded, closed or reset. Nothing is saved in the browser. Photos a visitor adds stay in the tab.
- **Links.** `#campaigns`, `#calendar`, `#reminders`, `#photos`, `#popular`, `#videos`, `#planner`, `#ideas`, `#cutter`, `#recipe-lab` and the other sections in `components/demo/sections.ts` open directly.
- **Trends, events and videos** show real public readings from the same public addresses as before. An event search sends the ZIP code and distance the visitor typed.
- **Not in the demo:** Bakery site, Facebook posts, most Settings pages and bakery specialties. The pictures in `public/demo/` were drawn for it.
- **Try it:** confirm an order and see the email, mark it ready, answer a sample Messenger or Instagram message, record waste, change a price, add a photo, plan a post, read a report for either of the two made-up locations, check a sample sales file, ask the sample assistant, draft a sample recipe, or confirm an assistant change.
- **Inbox.** Orders → Inbox shows three sample conversations. One is past the reply window. Suggested replies are written for this bakery and appear above the reply box. Sending a reply adds it to the sample thread and updates the conversation list. Creating an order adds a request on Requests and pickups. Reset demo puts the conversations back.
- **Assistant.** Home has a free-text chat and starter questions. Other demo pages have **Ask DoughForge**. `/api/demo/assistant` sends the question and a short picture of the sample bakery to OpenAI. The picture has no emails or phone numbers, and it includes the last 7 days of imported sales and completed DoughForge orders. A matching change still opens the same review card, and nothing changes until it is confirmed. If the model cannot answer, the earlier sample reply is used. Each visitor is limited to 30 questions an hour on one server.
- **Recipe Lab.** The visitor describes a bake or asks for a change. `/api/demo/recipe` drafts or revises the recipe with OpenAI. Prices are still typed in. If drafting is unavailable, the sample recipe is used. Each visitor is limited to 12 drafts an hour on one server.
- **Campaigns** says DoughForge doesn't post to Facebook or Instagram, so posts are copied and shared by hand. The signed-in Campaigns page says the same.
- **One demo bakery.** `/demo` and `/shop` both use Sample Street Bakery in Exampleville. `tests/plain-claims.test.ts` fails if they drift apart.
- **Connections** shows where each one stands: a sample Messenger and Instagram inbox, Square in testing, Toast by file upload, and Google, Facebook and Instagram not available yet. Update `components/demo/DemoSection.tsx` and `components/workspace/OtherConnections.tsx` when that changes.
- **Tour.** Seven optional steps. Escape closes it and returns to the button that opened it.

**How it is kept separate.** Workspace components call `useWorkspaceBackend()` (`components/workspace/backend.tsx`) instead of `fetch`. The signed-in pages use the normal routes. The demo supplies `lib/demo/backend.ts`, which answers in the tab and returns "This isn't part of the demo" for anything it doesn't know. There is no demo account and no exception in workspace sign-in. The page still sends a page view, reads the public trend feeds, asks for a drawing if someone uses **Generate with AI** in the cookie cutter, and sends the early access form when someone submits it.

`next.config.js` gives browser bundles small stand-ins for the Node modules that `lib/` uses (`lib/demo/browser/`). Servers keep the real modules.

When you add an action to a shared workspace component, add it to `lib/demo/backend.ts` too, or the demo will refuse it.

### Early access requests

The form is on the home page and in the demo. It asks for an email, with bakery name optional. The marketing box is separate and starts unticked. After someone joins, the page confirms it and plays a short confetti burst, then a window offers a demo. They are also sent a thank-you email; see below and [Demo booking](demo-booking.md). People who ask for less motion still see the thank-you, without the confetti.

Until it opens, visitors see "Opening soon" and no form. It opens only when all of these are true:

1. `EARLY_ACCESS_ENABLED` is exactly `true`.
2. `EARLY_ACCESS_CONTACT` in `lib/earlyAccess/contact.ts` has an operator name and a valid contact email. They are set to DoughForge and hello@doughforge.com, and visitors see both. The form doesn't mention a company, so it can open before the LLC is approved. Check that the inbox receives mail first: removal requests and demo notices go there.
3. The database settings are in place.
4. `early-access` is not in `DOUGHFORGE_KILL_SWITCH`.

Pages read these when the site is built, so redeploy after a change. The server checks again on every request. Both use `openEarlyAccess()` in `lib/earlyAccess/gate.ts`.

The form doesn't wait for the company or the legal review. The owner had the "How we use your details" section removed from the form on December 27 to keep it short. The same facts are on `/privacy`, linked in the footer. Update that page if the form or its storage changes.

**Thank-you email.** Joining sends one short email through Resend from `DoughForge <hello@doughforge.com>` (`WELCOME_FROM`), with replies to the same address. `AUTH_EMAIL_FROM` no longer affects it. It needs `RESEND_API_KEY`, `BETTER_AUTH_URL` and the doughforge.com domain verified in Resend. It's built in `lib/earlyAccess/welcome.ts`:

> **Thank you for joining DoughForge early access**
>
> Hello,
>
> Thank you for signing up. You’re on the DoughForge early access list, and we’ll email you when there’s a place for your bakery.
>
> If you’d like to see DoughForge before then, you can book a demo. This link works for 30 days.
>
> Book a demo *(link)*
>
> Didn’t ask for this? Reply to this email and we’ll remove you.

- Everyone gets it, whether or not they ticked the marketing box, so don't add news or offers. It leaves out the name and bakery, because whoever typed them may not own the address.
- **Once per person.** Filling in the form again sends another only if none was ever sent, the last one was refused, the last one has been unconfirmed for a day, or the last one is over 30 days old, when its demo link has expired. People who joined before this existed have never been sent one, so trying again sends it.
- **Limits.** 10 a day from one connection and 3 a day to one address. Confirmations also stop for the day (UTC) once 50 emails of any kind have gone out. Order, password reset and demo emails count towards the 50 but are never held back by it. Resend's free plan allows 100 a day, so at least 50 are left for them. At 50 a day, confirmations can't use more than about 1,550 of the 3,000 a month. When a limit is reached the person still joins, and the next try can send.
- **If it fails.** The person is saved first, and an email problem never undoes that. `email` in `DOUGHFORGE_KILL_SWITCH`, or missing email settings, means none is sent. Demos switched off means the email has no demo link.
- **Nothing shows who is on the list.** The reply is the same either way. Every reply waits 2.5 seconds after saving, and sending gives up after 2, so the time doesn't show it either. An email that takes longer is recorded as not confirmed, though it may still arrive.
- **For you.** `/admin/early-access` shows **Confirmation email** for each person: sent, not sent, or not confirmed. **Send again** skips the limits and the waiting time, still counts towards the day's emails, and is in the admin log.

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
| Kept for | 24 months (`RETENTION_MONTHS`), then MongoDB deletes it. This was 12, which could have ended soon after launch. The privacy page reads the same number. |
| Limits | 5 an hour per connection and 500 a day in total, counted in the database so all servers share them. IP addresses are stored only as a keyed code. |
| Failure | The visitor is told it couldn't be confirmed. We never say a request was saved unless the database returned it. If the database doesn’t answer, the reply comes within about 8 seconds, before Vercel’s limit. |
| Emails | One confirmation, described above. The record keeps when it was last tried and how it went. Booking a demo sends its own. |

**Viewing requests.** `/admin/early-access` lists and searches requests with their confirmation email, marketing, demo and invite status, and shows counts of home page views, demo opens and completed forms. It's one of the site-owner pages and shares their menu. Only the account IDs in `DOUGHFORGE_OWNER_USER_IDS` can use it; unset means nobody, and everyone else gets a plain 404 from the page and its API. It uses IDs because sign-up doesn't verify emails, so anyone could register yours. To find your ID, sign in and open `/account`. See [Site admin](site-admin.md). The CSV download has only people who agreed to marketing and haven’t unsubscribed. It stops spreadsheets from running cells as formulas, and each download is in the admin log.

**Counting.** Demo opens are ordinary `/demo` page views. A completed form adds one `early_access_requested` event with no personal details. This analytics has no consent prompt: it stores the page, type, time, referring website, campaign tags and kind of device, with no name, IP address or visitor ID. The consent banner covers only the Meta and Google tags on bakery pages.

## Before launch

Checked December 27, 2026, from the code, documentation and local tests. "Unknown" means it can only be seen in an outside account.

| Item | Status | Evidence or next step |
| --- | --- | --- |
| Company formed and legal details added | **Not done** | Name and email are in `lib/legal.ts`; the effective date is blank until the LLC is approved and the text is reviewed. |
| Early access contact and flag | **Done** | The owner reported on December 27 that the form is open on the live site and the database is healthy. The confirmation email is newer and goes live with the next deploy. |
| Demo hours | **Not done** | None are set, so people can only ask for a demo. See [Demo booking](demo-booking.md). |
| Lawyer's review of privacy and terms | **Not done** | The public pages do not say they are drafts. Both pages stay out of search results until that review is done. The privacy page now covers early access too. |
| Decide who can create accounts | **Decided, not set in Vercel** | Invite-only. Set `SIGNUP_INVITE_ONLY=true` in Vercel and redeploy. Until then `/sign-up` is open to anyone, and emails aren't verified. See [Site admin](site-admin.md) and below. |
| Working OpenAI key | **Done locally** | The replaced local key answered live chats on December 27. The key in Vercel is unknown. |
| ChatKit domain key for the live site | **Unknown** | A key is set locally. Check that it was made for the live domain. |
| Model update before January 14, 2027 | **Done in code, unknown in Vercel** | The default is `gpt-6-luna`. Remove any `OPENAI_MODEL` or `OPENAI_RECIPE_MODEL` setting that names `gpt-4.1-mini` or `gpt-4o-mini`. |
| Test with a real database and a signed-in account | **Partly done** | Sign-up by invite, sign-in and the workspace worked on a throwaway MongoDB server on December 27. The live database hasn’t been tested. |
| Email provider | **Check in Vercel** | Confirmation, demo and password emails need `RESEND_API_KEY` and `BETTER_AUTH_URL`. Confirmations come from hello@doughforge.com, so doughforge.com must be verified in Resend. Demo and password emails also need `AUTH_EMAIL_FROM` with a verified sender. If one is missing, people still join and the admin list says "Not sent". After deploying, fill in the form with your own address to check. |
| Square sandbox run | **Not done** | Tested only with made-up replies. See [Bakery connections](bakery-connections.md). |
| Backups | **Unknown** | The app has only a manual export for each bakery. Check backups in MongoDB Atlas. |
| Monitoring and alerts | **Not done** | There is a support page to look at, but nothing sends an alert. |

**What a stranger can do after signing up:** create a bakery, publish a public shop and site, upload photos, receive order requests with customer details, use the assistant and Recipe Lab if a working OpenAI key is set, and send order emails if Resend is set up. `new-onboarding` in `DOUGHFORGE_KILL_SWITCH` stops new bakeries, not new accounts.

## Sign-in redirect

The sign-in page used to follow any address in `?next=`, so a link could send someone to another site after they signed in. It now goes through `safeNextPath()` in `lib/safeNextPath.ts`, which allows only paths on this site and otherwise uses `/workspace`. Sign-in is the only page that reads `next`; sign-up always goes to onboarding. Use the same function anywhere else that needs it.

Better Auth has a similar option, `callbackURL`. Our pages don't send it, and Better Auth already refuses other sites.

## Tests

- `tests/public-demo.test.ts`: demo actions with the network blocked, including campaigns, photos, ideas, reminders and the sample inbox, what the demo code can import, the browser stand-ins, and that workspace routes still check who is signed in.
- `tests/stores/early-access.test.ts`: the opening rules, consent wording and versions, unsubscribing, validation, limits across servers, repeat requests, storage failures, owner access and what the export includes.
- `tests/stores/early-access-confirmation.test.ts`: the exact email, sending once, trying again, failures and the switches, each limit, the same reply and timing for everyone, and the emailed demo link. `tests/stores/admin.test.ts` covers **Send again**.
- `tests/stores/demo-booking.test.ts`: see [Demo booking](demo-booking.md).
- `tests/landing-page.test.ts`: the home page copy and order, cleaning and keeping campaign tags, and the consent-gated Lead event.
- `tests/sign-up-by-invitation.test.ts`: what the sign-up and sign-in pages say with invite-only and early access on or off.
- `tests/sign-in-redirect.test.ts`: allowed and refused `next` addresses, that every page reading `next` uses the check, and Better Auth's `callbackURL`.
