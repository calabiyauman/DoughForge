# DoughForge landing page

## December 30, 2026 — Orders from Messenger and Instagram

The home page now leads with turning Messenger and Instagram orders into an organized system. Fonts, colors, the logo and shared components are unchanged. The page runs in this order: hero, inbox, pricing, early access, the earlier sections, then links to the demo, sample shop and cookie cutter.

- **Title:** `DoughForge — Your DMs aren't an order system | Early access for independent bakeries`. The description and Open Graph tags reuse the hero subhead. The default description in `app/layout.tsx` is unchanged.
- **Hero:** "For independent & cottage bakeries" above "Your DMs aren't an order system." **Get early access** is the main button and scrolls to `#early-access`. **See the sample shop** is a plain link to `/shop`. The photo caption now shows an example order.
- **One inbox for every order** (`#inbox`): three points, the promise that replies never send without approval, and a still mockup built from text and CSS. The mockup has no photos and no controls.
- **Pricing** (`#pricing`): "$99/month. The whole workspace. No percentage fees on your orders." The comparison with tools that charge 5% or more names no company, and the $4,000 example is simple arithmetic. A note says deposits go through the owner's own payment link. The add-on note covers prepaid AI credit packs and reads the size and price from `lib/billing/sandboxCatalog.ts`. Planned add-ons stay unmentioned. Billing prices were not changed.
- **Early access** moved up to follow pricing. See [Public demo and early access](public-demo-and-early-access.md) for the fields, campaign tags, sender and success message.
- **Menu and footer:** `earlyAccessHref` on `AppChrome` puts **Get early access** ahead of the demo links on `/`, `/about`, `/cutter` and the sample `/shop` and `/site`. Legal pages, sign-in pages and real bakery shops and sites keep the old menu. On phones the home page hides the menu button because the hero button is right below it, and the other marketing pages hide **Trends** to keep the menu on one line.
- **Meta Pixel:** the logic moved to `components/analytics/landingPixel.ts` so tests can run it. Lead still fires only after an accepted response, only with consent and only on the live home page, now at most once per page load. SignupClick also counts the `nav` and `pricing` buttons.
- `tests/landing-page.test.ts` covers the copy, the order of sections, menus, campaign tags and the pixel.

### Decide before launch

`/privacy` and `/data-deletion` were left alone on purpose.

| Claim or change | What the product does today |
| --- | --- |
| Campaign tags saved with a signup | `/privacy` lists only email, name and bakery name for early access. It mentions campaign tags only for anonymous page views, which are kept for a shorter time. It also doesn't mention keeping the tags in the tab's session storage. |
| Pickup calendar | There is no calendar of pickups. Requests and pickups is a list sorted by date, What to make covers one day, and Calendar shows marketing posts and holidays. |
| Deposits | DoughForge takes no payments. The owner pastes their own payment link into a reply and records money received by hand. The inbox order form has no deposit field, and the public shop only says a deposit may be asked for. |
| AI-drafted replies approved in one tap | In the signed-in inbox the owner presses **Suggest a reply**, taps the suggestion, then presses **Send**. Replies work only within 24 hours of the customer's last message. Approval is always required. |
| Orders into forms | The owner opens **Create order** and fills it in. Customers aren't sent a form from the inbox. |
| Messenger and Instagram inbox | Needs a Facebook Page, an Instagram professional account linked to it, and Meta App Review. See [Facebook posts and inbox](facebook-posts-and-inbox.md). |
| $99/month for the whole workspace | Billing has three sandbox plans: $79, $179 and $299 a month. `bakery-hybrid-billing.md` says not to change them for launch. `/terms` has no billing terms. |
| Included AI credits and $20 packs | Pack checkout is sandbox-only and metering is off. No included allowance is defined for a $99 plan. |

## December 28, 2026 — Brand mark, Our story, and landing measurement

PR #11 refreshed the cream and coral sourdough mark in `public/brand/doughforge-mark.png`, the shared logo lockup, and the browser icon. The home page copy now describes DoughForge’s intelligent growth mission. `/about` tells the founding story and links cottage bakers to early access.

The landing page can load Meta Pixel `1676988853678523` only on the production hosts `doughforge.com` and `www.doughforge.com`, and only after the visitor allows ad measurement. It records PageView, SignupClick, and Lead after an accepted early-access response. Form fields are not sent to Meta. The ad-measurement choice is stored in the browser and is separate from marketing-email consent. Preview hosts do not load the pixel. The prompt on the home page says ad measurement stays off unless the visitor allows it, and it does not name the ad platform. Privacy wording on `/privacy` still describes what is sent if the visitor allows it.

The home page still links to `/demo`, `/shop`, `/cutter` and `/about`. The hero button said **Try the workspace demo** until December 30, 2026. Campaign copy says Facebook posts go out only after the owner reviews and approves them, and Instagram posts are shared by hand. The marketing page has no chat.

## December 26, 2026 — Public home page

`app/page.tsx` renders `/` with the existing navigation, footer, skip-link target and first-party page-view beacon. `app/landing.module.css` scopes the layout and navigation refinements to this page. The home page does not load bakery records or call posting, order or planner APIs.

- **Try the workspace demo** opens the sample workspace at `/demo`, and **Get early access** goes to the form lower on the page. See [Public demo and early access](public-demo-and-early-access.md). The home page’s three sample drafts are static examples; native radio controls switch between Instagram, Facebook and email without publishing or saving anything.
- **Plan for holidays and events** opens Events and holidays in the demo (`/demo#planner`). The Valentine’s cake is an example idea, not an upcoming deadline or live product. See [Bakery trends](bakery-trends.md#holiday-and-event-planner) for the week/month views, campaign dates and vendor guide.
- Links to `/demo#popular`, `/demo#photos` and `/shop` let visitors try each part of the workflow. Sign-in and `/cutter` remain available. The early access section replaced the **Set up your bakery** button on December 27, 2026. `/sign-up` itself is unchanged.
- The header has **Demo** and **Trends** (`/demo#popular`). Until December 27, 2026 these opened the Studio, which is now part of the workspace and demo. See [Where the Studio went](workspace-layout.md#where-the-studio-went).

The home page, `/about` and the sample shop use the local bakery photos in `public/landing/`. Captions and alt text describe the food only.

## December 28, 2026 — Public copy no longer names a specific bakery

Home, `/about`, the sample shop, the test fixture and the launch notes now describe independent bakeries in general. The landing photos stay. Alt text, captions and the footer describe the food and the product, and they do not name a bakery, town or photographer. The sample shop still uses those photos from `public/landing/`, including `cookie-tray.jpg`. Test onboarding uses Harbor Loaf Bakery in Millford and Lakeside, MN. `tests/plain-claims.test.ts` still checks that the public sample shop does not include the earlier bakery name or towns.

## December 28, 2026 — Ad measurement prompt

The home-page ad measurement prompt no longer names a specific ad platform. It still asks before any optional measurement, and **Privacy details** still explains what is shared if someone allows it.

## December 28, 2026 — Legal pages

`/privacy` and `/terms` no longer show the draft notice. They still stay out of search results until the business name, effective date and lawyer review in `lib/legal.ts` are complete.

The public pages are written for visitors. Privacy no longer describes Google access as a future plan, and it no longer hedges checkout, billing or Square as features that are not ready. Terms no longer lists topics still to be completed with a lawyer. Those details can be added later without putting unfinished wording on the page.

## December 27, 2026: Privacy and terms

The shared footer links to `/privacy` and `/terms` on every page that uses it, including the home page.

- Both pages stay hidden from search engines until nothing is missing from `LEGAL` in `lib/legal.ts`: a business name with `businessNameApproved: true` (only once the state has approved it), a contact email, an effective date, and `reviewed: true` (only once a lawyer has read both pages). The contact email shows as soon as it is valid. The pages do not show a draft banner.
- The page says DoughForge doesn't post to Facebook or Instagram and posts are copied and shared by hand. It names Wikipedia and Mastodon as the trend sources. Change this only when a connection really works.
- The privacy page describes what the code does. Change it together with any new stored data, outside service or retention period. Assistant and analytics periods are read from the code.
- Google's section says DoughForge does not connect to Google accounts. Update that section, and check it against Google's current rules, before offering a Google connection.
- Data deletion is at `/privacy#delete`. There is no self-serve way to delete a sign-in account, so the page asks people to email. Someone has to handle those requests.

## December 27, 2026: Wording rule for customer-facing text

**Say what the bakery gets.** Leave out things people already expect and details of how the software works.

- Don't reassure people about the basics, such as records being separate from other bakeries.
- Don't mention tenants, storage, servers, setting names, kill switches or deploys on a page a customer can see.
- Do say what someone couldn't guess and may need: who can see something, what is made up, what is lost on reload, what is sent to another company, and whether a button sends or charges anything.
- If a line adds nothing, delete it. An error should say what to do next.

This doesn't change the privacy and terms pages, consent wording, warnings before deleting or sharing, or the site owner's `/admin` pages.

What changed:

- **Early access form** asks for an email, with name and bakery name optional. After someone joins, a window offers a demo. See [Demo booking](demo-booking.md).
- **Early access** (home page and demo) now says "Keep your products, orders, stock and sales in one place."
- **Sign-in and sign-up:** removed the note about browser records and the mentions of workspace configuration. Sign-up says that anything made in the demo won't carry over.
- **Public shops and sites:** closed and unavailable pages no longer show setting names, storage or deploy notes. Bakery sites no longer tell visitors that details were imported.
- **Cookie cutter, sample shop, videos and the former Studio:** shorter text about where changes are saved, and no mention of API keys or SMS connections.
- **Paused features** (`lib/workspace/killSwitch.ts`) say what is paused, not which switch did it. The `/admin` inbox message is unchanged.
- **Reports, invoices, drafts and website import:** notes no longer describe how records are stored or generated. Invoices and drafts saved earlier keep their old notes.
- **Workspace:** a missing setting now shows "Your workspace isn't available right now. Please try again later." and its name goes only to the server log. Form errors use the names on the form ("Enter a price."), not field names. The site, setup, Square, ads tracking, bakery notes and campaign pages lost notes that only reassured. An empty public shop says there's nothing to order yet.

## Regression checklist

- Check that **Get early access** is fully visible on the first screen at 390×844 and 1440×900, including while the ad measurement prompt is open, and that it reaches the form.
- Check the full page at 1440px and 360px, then check for overflow at 320px. The hero and planner stack on smaller screens. Both photos should load without remote image requests.
- Tab into the sample draft and use the arrow keys to change channels. Check the visible text, focus outline and accessible name for each selection. Switching channels should not move the page.
- Verify the planner links include `#planner`, the main landmark remains `#main-content`, and the public demo, shop and cutter links are still present.
- Run `npm run typecheck` and the public demo, accessibility, analytics and public-page isolation regressions in `tests/`.
