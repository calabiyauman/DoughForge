# Workspace layout

The signed-in bakery workspace has a left menu on desktop and a **Menu** button on phones. Home opens on the assistant. Every other area has its own pages, shown as tabs (a small drop-down on phones). Added December 27, 2026. Later that day the public Studio was merged in, so there is one app with one menu. See [Where the Studio went](#where-the-studio-went).

## The menu

| Area | Pages |
| --- | --- |
| Home | Greeting, **Today**, the assistant and your chats: `/workspace` |
| Orders | Requests and pickups `/workspace/shop`, Invoices and deposits `/workspace/shop/invoices`, Shop settings `/workspace/shop/settings` |
| Kitchen | What to make `/workspace/kitchen`, Ingredients `/workspace/kitchen/ingredients`, Recipes `/workspace/kitchen/recipes`, Recipe Lab `/workspace/kitchen/recipe-lab`, Stock history `/workspace/kitchen/history` |
| Products | Products `/workspace/products`, Cookie cutter `/workspace/products/cutter` |
| Marketing | Campaigns `/workspace/campaigns`, Calendar `/workspace/calendar`, Photos `/workspace/photos`, Trends and events `/workspace/trends`, Bakery site `/workspace/site` |
| Sales and reports | Reports `/workspace/sales`, Import sales `/workspace/sales/import` |
| Settings | Bakery profile `/workspace/onboarding`, Business details `/workspace/settings`, Connections `/workspace/connections`, Bakery notes `/workspace/context`, Ads tracking `/workspace/settings/ads`, Support `/workspace/support`, Backup and deletion `/workspace/settings/backup` |

Below the menu: Your account and Sign out.

Trends and events has four views on one page: Events and holidays (`#planner`), Popular now (`#popular`), Videos (`#videos`) and Saved ideas (`#ideas`).

- **Roles.** `workspaceNavigation(role)` in `lib/workspace/navigation.ts` leaves out Settings pages a role can't use. This only tidies the menu. Each page and API still checks access itself, and permissions didn't change.
- **DoughForge admin.** The layout adds this link on the server when `isSiteOwner` says so, which depends on `DOUGHFORGE_OWNER_USER_IDS`. For anyone else the link is in neither the page nor the browser code. The admin pages check access separately.
- **Setup.** Until a bakery has finished setup there is no menu, only the setup steps.

## Home

- **Today** lists only what needs someone: new requests, today's pickups and deliveries, ingredients that confirmed orders in the next 7 days will run short of, campaign drafts to approve, posts planned for today and one marketing reminder. `todayItems` in `lib/workspace/dailyWork.ts` picks them by role. There is no reorder level, so "low stock" always means short for confirmed orders.
- **A new bakery** sees three steps instead: add a product, bring in details, ask a question. They go away once there is a product.
- **When the assistant is off, not set up or failing**, a short message takes its place. Today, the menu and every page keep working.
- On a phone, Today is hidden while a chat is open.

## Colors

`lib/workspace/areas.ts` is the only list of area colors: Orders blue, Kitchen orange, Products purple, Marketing pink, Sales green, General gray. The menu, Today, starter questions and chat labels all use it. A color always comes with an icon and a name. Text meets WCAG AA contrast on its tint and on white, which `tests/workspace-layout.test.ts` checks.

## Where things moved

| Before | Now |
| --- | --- |
| Overview: next task | Home, **Today** |
| Overview: catalog | Products |
| Overview: campaign drafts and recommendations | Marketing, Campaigns |
| Overview: sales import | Sales and reports, Import sales |
| Overview: report and shop activity counts | Sales and reports, Reports |
| Overview: ads tracking and ad spend | Settings, Ads tracking |
| Overview: storage size, database and kill-switch status, recent events | Settings, Support, in plain words with technical details folded |
| Overview: backup, restore, deletion | Settings, Backup and deletion |
| Shop: requests | Orders, Requests and pickups |
| Shop: production list | Kitchen, What to make |
| Shop: invoices | Orders, Invoices and deposits |
| Shop: shop settings | Orders, Shop settings |
| Kitchen: ingredients, recipes, history | Kitchen, one page each |
| Assistant page | Home |
| Links to Studio videos and public trends | Marketing, Trends and events |
| Everything in the Studio | [Where the Studio went](#where-the-studio-went) |

Old addresses still work. `/workspace/assistant` redirects to Home. A browser never sends the part after `#` to the server, so `MovedSections` on Home forwards `#catalog`, `#campaigns`, `#saved-drafts`, `#manual-draft`, `#requests` and `#sales-import`. The list is in `lib/workspace/navigation.ts`.

## Marketing records

- **One kind of campaign.** A campaign can also have a day, time, channels, text for each channel, a photo, price, pickup and an order link. Campaigns saved before December 27, 2026 don't have these and need no migration: `planOf` in `lib/workspace/marketing.ts` fills in blanks when they're read.
- **Status** is Draft or Approved. Changing an approved campaign makes it a draft again. Approving doesn't post or send anything. The bakery copies the text and posts it.
- **Photos** are one record each in `photos`, the same collection product photos already used. The browser shrinks each one to 1500 px before sending it. A photo used by a product or a campaign can't be deleted. Each new photo records who added it (`addedBy`). Photos from before December 27, 2026 don't have that, so only owners and managers can change them.
- **Bakery picture.** One picture or logo for each bakery, set on Settings, Bakery profile. See [Bakery picture](#bakery-picture).
- **Reminders** are worked out from campaigns: a missing photo, a missing price, or nothing planned for the week. Only the answer is saved (ask tomorrow, next week, or turn the weekly one off). They show on Calendar and in Today. Nothing is texted or emailed.
- **Saved ideas** hold a name, topic, link, date, notes and an optional two-batch test.
- **Export, restore and deletion** include campaigns, photos, ideas and reminder answers.

| Limit for each bakery | |
| --- | --- |
| Photos | 200, and 100 MB in total |
| One photo | 1.5 MB after shrinking |
| Bakery picture | 1. It counts towards the 100 MB but not the 200 |
| Campaigns | 1,000 |
| Saved ideas | 200 |
| Reminder answers | 500 |

| Who can | Owner, manager | Employee |
| --- | --- | --- |
| Write and edit campaign drafts, save ideas, answer reminders | Yes | Yes |
| Approve campaigns | Yes | No |
| Delete campaigns | Any | Only their own drafts |
| Add photos, on Photos or while writing a post | Yes | Yes |
| Rename and delete photos | Any | Only ones they added, and not once a product, an approved campaign or someone else's post uses them |
| Add, change and remove the bakery picture | Yes | No, but they see it |

The server checks these rules (`employeeCanChangePhoto` in `lib/workspace/marketing.ts` and the `add-photos` action), and the Photos page uses the same function to decide which buttons to show. Nobody can delete a photo while anything uses it, so an employee first takes it out of their own draft. The assistant has no photo tools, so its permissions didn't change.

The assistant can read which campaigns have a day, and can suggest a day when it proposes a draft. As before, nothing is saved until someone confirms.

## Bakery picture

- **Where it shows:** in the workspace menu in place of the DoughForge mark, on a computer and a phone, and beside the bakery's name on its public shop and site. Without one, everything looks as it did before. The demo has none.
- **Size:** the browser makes it a square JPEG of up to 512 px on white. A photo is cropped to its middle. PNG and WebP pictures, and very wide or tall ones, are shown whole. SVG isn't accepted.
- **Storage:** it's a record in `photos`, and `logoId` on the bakery says which one. A new picture replaces and deletes the old one. If that stops halfway, the spare picture shows up in Photos, where it can be deleted.
- **Kept apart:** it isn't listed on Photos or offered in posts, and it can't be renamed, deleted or used in a post or product from there.
- **Public:** the shop and site photo addresses serve this picture and the photos of listed products, only while that page is open. Other photos stay private.
- **Export, restore and deletion** cover it like other photos. If its file is gone when a backup is restored, the bakery has no picture.
- **Code:** `components/workspace/BakeryPicture.tsx`, `POST` and `DELETE /api/workspace/logo`, and `saveBakeryLogo` in `lib/workspace/service.ts`.

## Where the Studio went

The Studio (`public/studio.html`) was a browser-only sample with its own menu. A signed-in owner who opened it left their account without noticing. It closed on December 27, 2026.

| Studio feature | Result | Where it is now |
| --- | --- | --- |
| Studio home and next steps | Duplicate | Home, Today |
| Campaign list, search by status | Moved | Marketing, Campaigns |
| New campaign: product, details, price, pickup, link, photo, date, time | Moved | Campaigns, **New draft** |
| Draft text for Facebook, Instagram and email, with copy buttons | Moved | Campaigns |
| "Review" status | Merged | Draft. Owners and managers approve. |
| Calendar, month and week | Moved | Marketing, Calendar |
| Nudges: ask tomorrow, next week, turn off | Moved | Calendar, Reminders, and Today |
| Nudge time of day | Dropped | Nothing is sent, so there's no time to choose |
| Photo library, add, reuse, delete | Moved | Marketing, Photos |
| Built-in sample photos | Dropped | The demo has its own pictures |
| Popular trends, bakery posts, reading lists, sources | Moved | Trends and events, Popular now |
| Last trend reading kept in the browser | Dropped | The page reads it again |
| Holiday and event planner, holiday trends | Duplicate | Trends and events, Events and holidays |
| Baking videos, new uploads, YouTube search, two-batch tests | Moved | Trends and events, Videos |
| Watchlist | Moved | Trends and events, Saved ideas |
| Preorder reservations and "Most reserved" sort | Duplicate | Orders and daily limits on real products |
| Settings, writing style, pickup places, website import | Duplicate | Settings, Bakery profile and Business details |
| Bakery specialties | Duplicate | Settings, Business details. Not in the demo. |
| Profile picture | Moved | Settings, Bakery profile, as the bakery picture |
| Ask DoughForge explanation window | Duplicate | The real assistant, and the sample assistant in the demo |
| `/cutter` | Added inside | Products, Cookie cutter. `/cutter` still works without an account. |
| `/recipe-lab` | Added inside | Kitchen, Recipe Lab. Signed-in people who open `/recipe-lab` are taken there. |

**Old links.** `/studio.html` is now a small page that sends people on: to the workspace if they're signed in, otherwise to the matching part of `/demo`. A browser never sends the part after `#` to the server, so `public/studio-forward.js` does it in the page.

| Old link | Signed in | Visitor |
| --- | --- | --- |
| `#trends` | `/workspace/trends#popular` | `/demo#popular` |
| `#videos` | `/workspace/trends#videos` | `/demo#videos` |
| `#planner` | `/workspace/trends#planner` | `/demo#planner` |
| `#photos` | `/workspace/photos` | `/demo#photos` |
| `#campaigns` | `/workspace/campaigns` | `/demo#campaigns` |
| `#calendar` | `/workspace/calendar` | `/demo#calendar` |
| `#nudges` | `/workspace/calendar#reminders` | `/demo#reminders` |
| `#settings` | `/workspace/settings` | `/demo` |
| Anything else | `/workspace` | `/demo` |

**People with Studio work.** If the browser still has campaigns, photos or ideas from the Studio, owners and managers see "Bring in what you made in the Studio" on Campaigns. It copies them after they agree, as drafts, and leaves out the samples. The old data in the browser is only read, never changed or deleted. Campaigns with the same title and day, and ideas with the same name, aren't copied twice. The old profile picture becomes the bakery picture if the bakery has none. Photos already copied are remembered in the browser, so clearing its data can offer the same photos again. The code is `StudioImport.tsx` and `lib/workspace/studioImport.ts`. Remove both when nobody needs them.

## Forms

- Lists come first. **Add** and **Edit** open the form in place, and less common fields are under **More options**.
- Delivery fees are typed in dollars. They are still saved in cents.
- Amounts can be typed as `$1,500` or `9.50`. Anything that isn't a number is refused with a message, not saved as empty or zero (`lib/workspace/typedNumber.ts`).
- A daily limit of 0 means no limit. The product form and list say so.
- On Business details, the save bar stays above the **Ask DoughForge** button. It used to be partly covered on a computer and hidden on a phone.
- When there are no orders, the Orders page says how to try one: show a product on the shop, then order it as a customer. Orders can't be typed in by the bakery.
- The bakery profile asks for a ZIP code and travel distance only when event search is on. Hours use time pickers. No rule or required field changed.

## Code

- `app/workspace/layout.tsx`, `components/workspace/shell/`: the frame and menu. The public demo uses the same shell with its own links (`components/demo/sections.ts`).
- `lib/workspace/page.ts`: `openWorkspacePage(path)`, the sign-in and setup check for a page.
- `components/workspace/marketing/`: campaign editor, calendar, photos, reminders and the one-time import. `components/trends/`: the four Trends and events views.
- `components/cutter/` and `components/recipe-lab/`: shared by the workspace, the demo and the public pages. The cookie cutter has its own styles, so the general rules in `public/bakery.css`, `app/brand.css` and `workspace.css.ts` skip anything inside `.cutter`.
- `components/workspace/home/`: first steps and forwarding of old links.
- Menu links load a full page on purpose, so each one shows fresh data and rechecks access.

## Checks

`tests/workspace-layout.test.ts` covers the menu by role, that every link has a page and every page is in the menu, moved links, the admin link, contrast and chat labels. `tests/stores/marketing.test.ts` covers roles, separation between bakeries, limits, older campaigns, and export, restore and deletion of the marketing records. `tests/stores/bakery-picture.test.ts` covers the same for the bakery picture, and what the public can open. `tests/studio-forward.test.ts` covers every old Studio link and the import.

Checked on December 27, 2026 in a temporary copy with made-up data and scripted replies, in Microsoft Edge at 1366x860 and 390x844: every page for a new and a busy bakery, an employee, a site owner, setup, the assistant turned off and failing, old links, and `/demo`. No page scrolled sideways. Not checked: a real phone, a screen reader, other browsers, or a signed-in session on the real database.

Checked again later that day at 1440 and 390 wide, with real sign-up and sign-in on a throwaway MongoDB server: invite link, setup, a product, a customer order, the kitchen list, settings, signing out and in, an employee, a site owner and an ordinary owner. There is no screen for adding an employee, so the test added that membership in the database.

After the Studio was merged, checked again at 1440 and 390 wide in Microsoft Edge with a production build, real sign-in and a throwaway MongoDB server. An owner on a computer and a new bakery on a phone each added a photo, planned a post, saw it on Calendar and Home, changed and approved it, signed out and in, used every old Studio link, brought in Studio work, and deleted the post and photo. An employee could write a draft but not approve it or delete someone else's, and the server refused the same things. Not checked: a real phone, a screen reader, other browsers, the live database or live AI replies.

The bakery picture and employee photos were checked the same way, at the same sizes. An owner added a photo, a wide logo and a round logo, removed one, and saw it in the menu and on the public shop and site. An employee added photos on Photos and in a post, and renamed and deleted their own. Direct requests to change the owner's photo, an approved campaign's photo or the bakery picture were refused.
