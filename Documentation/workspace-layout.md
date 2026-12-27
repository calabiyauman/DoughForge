# Workspace layout

The signed-in bakery workspace has a left menu on desktop and a **Menu** button on phones. Home opens on the assistant. Every other area has its own pages, shown as tabs (a small drop-down on phones). Added December 27, 2026.

## The menu

| Area | Pages |
| --- | --- |
| Home | Greeting, **Today**, the assistant and your chats: `/workspace` |
| Orders | Requests and pickups `/workspace/shop`, Invoices and deposits `/workspace/shop/invoices`, Shop settings `/workspace/shop/settings` |
| Kitchen | What to make `/workspace/kitchen`, Ingredients `/workspace/kitchen/ingredients`, Recipes `/workspace/kitchen/recipes`, Stock history `/workspace/kitchen/history` |
| Products | `/workspace/products` |
| Marketing | Campaigns `/workspace/campaigns`, Trends and events `/workspace/trends`, Bakery site `/workspace/site` |
| Sales and reports | Reports `/workspace/sales`, Import sales `/workspace/sales/import` |
| Settings | Bakery profile `/workspace/onboarding`, Business details `/workspace/settings`, Connections `/workspace/connections`, Bakery notes `/workspace/context`, Ads tracking `/workspace/settings/ads`, Support `/workspace/support`, Backup and deletion `/workspace/settings/backup` |

Below the menu: Studio, Your account and Sign out.

- **Roles.** `workspaceNavigation(role)` in `lib/workspace/navigation.ts` leaves out Settings pages a role can't use. This only tidies the menu. Each page and API still checks access itself, and permissions didn't change.
- **DoughForge admin.** The layout adds this link on the server when `isSiteOwner` says so, which depends on `DOUGHFORGE_OWNER_USER_IDS`. For anyone else the link is in neither the page nor the browser code. The admin pages check access separately.
- **Setup.** Until a bakery has finished setup there is no menu, only the setup steps.

## Home

- **Today** lists only what needs someone: new requests, today's pickups and deliveries, ingredients that confirmed orders in the next 7 days will run short of, and campaign drafts to approve. `todayItems` in `lib/workspace/dailyWork.ts` picks them by role. There is no reorder level, so "low stock" always means short for confirmed orders.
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

Old addresses still work. `/workspace/assistant` redirects to Home. A browser never sends the part after `#` to the server, so `MovedSections` on Home forwards `#catalog`, `#campaigns`, `#saved-drafts`, `#manual-draft`, `#requests` and `#sales-import`. The list is in `lib/workspace/navigation.ts`.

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
- `components/workspace/home/`: first steps and forwarding of old links.
- Menu links load a full page on purpose, so each one shows fresh data and rechecks access.

## Checks

`tests/workspace-layout.test.ts` covers the menu by role, that every link has a page and every page is in the menu, moved links, the admin link, contrast and chat labels.

Checked on December 27, 2026 in a temporary copy with made-up data and scripted replies, in Microsoft Edge at 1366x860 and 390x844: every page for a new and a busy bakery, an employee, a site owner, setup, the assistant turned off and failing, old links, and `/demo`. No page scrolled sideways. Not checked: a real phone, a screen reader, other browsers, or a signed-in session on the real database.

Checked again later that day at 1440 and 390 wide, with real sign-up and sign-in on a throwaway MongoDB server: invite link, setup, a product, a customer order, the kitchen list, settings, signing out and in, an employee, a site owner and an ordinary owner. There is no screen for adding an employee, so the test added that membership in the database.
