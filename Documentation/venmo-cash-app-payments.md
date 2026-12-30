# Venmo and Cash App payment links

Added December 30, 2026. A bakery can save its Venmo username and Cash App $cashtag. After the bakery confirms an order, the customer gets links that open Venmo or Cash App with the amount filled in.

**Payment stays manual.** DoughForge doesn't move money, doesn't learn whether anyone paid, and doesn't check that a handle belongs to the bakery. Staff still record what they received in [Invoices and deposits](bakery-waitlists-invoices.md).

## Setup

Orders → Shop settings (`/workspace/shop/settings#payments`) has **Venmo and Cash App**. Owners and managers can save one or both. An empty field turns that option off. Employees don't see the form and can't change it.

After saving, a link opens each profile so the owner can check it's theirs.

| Service | Accepted | Stored |
| --- | --- | --- |
| Venmo | 5 to 30 letters, numbers, hyphens or underscores, starting with a letter | Without `@` |
| Cash App | Up to 20 letters and numbers, with at least one letter | Without `$` |

A pasted profile link works too: `venmo.com/u/<name>`, `account.venmo.com/u/<name>`, `venmo.com/<name>`, `cash.app/$<tag>` and `cash.app/$<tag>/<amount>`. Only the handle is kept. Links to any other site are refused. Letter case is kept as typed.

## When customers see it

Only once an order is **confirmed** or **ready**. Before that the order is a request: the bakery may decline it, it may be waitlisted, and the amount is an estimate. Money sent through these apps is hard to get back, so the request form and the receipt show no payment options.

- **Order status page.** After sending a request, the customer gets **View order status**. The page shows the status, date, location and items. Once the order is confirmed it adds the amount due and a **Pay with Venmo** or **Pay with Cash App** button, with the handle underneath.
- **Confirmation email.** When [order emails](customer-order-emails.md) are on, the confirmation email includes the amount due, the payment links and the order status link. Staff review it before sending. The ready email is unchanged.

The order status page is new. The shop had no customer page after confirmation, and email is off by default, so without it most customers would never see the options.

### Amount

The amount comes from the invoice made at confirmation.

- A confirmed order with a deposit asks for what's left of the deposit.
- After the deposit is recorded, or once the order is ready, it asks for the balance.
- When the full amount is recorded, the page says "Payment received" and shows no buttons. Completed and declined orders show none.

## Other places

- **Requests and pickups** and **Invoices and deposits**: owners and managers open **Payment links** on an order to copy a payment link or the order link. Links update after money is recorded. Staff can also copy links for a balance left on a completed order.
- **Inbox**: **Add payment link** under the reply box holds an optional amount, a button for each saved service, and the existing custom link field. With no amount, a confirmed order created from that conversation supplies one. Otherwise the link opens the profile. Nothing is sent until **Send**.

## Links

The server builds every link from the saved handle.

| | With an amount | Without |
| --- | --- | --- |
| Venmo | `https://venmo.com/<name>?txn=pay&amount=12.50&note=Order%20AB12CD34` | `https://venmo.com/u/<name>` |
| Cash App | `https://cash.app/$<tag>/12.50` | `https://cash.app/$<tag>` |

The Venmo note is `Order <reference>`, or `Bakery order` in the inbox when there's no order. It never holds a name, contact detail, item or order note, because Venmo notes can be public. Cash App links take no note, and amounts under $1 open the profile.

Checked December 30, 2026: Cash App documents `cash.app/$<tag>`, and Venmo's app claims `venmo.com/u/*`. Neither publishes documentation for filled-in amounts. Both services handle these forms today: Venmo sends the link to its payment-link page on a computer and to the app on a phone, and Cash App accepts an amount after the $cashtag. Either could change without notice. The handle shown under each button and in the email is the fallback.

## Order status link

`/shop/<slug>/order/<token>`. The token is signed with `BETTER_AUTH_SECRET` and holds only the bakery and order IDs. Nothing new is stored per order.

- It shows no customer name, email, phone or notes.
- It loads no analytics or ad tags, isn't indexed or cached, and sends no referrer.
- It stops working if the shop is switched off, the bakery is suspended or deleted, `public-shop` is in the kill switch, or `BETTER_AUTH_SECRET` changes. It keeps working outside the shop's open dates, so earlier orders can still be paid.
- Emails and the copy button include it only when `BETTER_AUTH_URL` is set.

## Storage

`bakeries.payments` holds `{ venmo, cashApp }`, apart from `storefront`, so it isn't in public shop data and saving shop settings doesn't touch it. Both stores support it. It's in the backup, comes back on restore, and goes when the bakery is deleted. An invalid handle in a backup stops the restore. Restoring a backup from before this feature clears the handles.

A bakery with no handles looks and behaves as before.

## Demo

The demo bakery has no handles. The demo inbox offers sample Venmo and Cash App links on `example.com`. The sample shop at `/shop` has no payment options.

## Limits and things to decide

- The invoice total is the catalog price plus delivery. There's no way to change the price of an order in DoughForge, so a custom quote still needs a typed amount in the inbox or a custom link.
- Links in an email or message keep the amount they were made with. The order status page is always current.
- Until staff record a payment, the page keeps asking for it.
- DoughForge can't confirm who owns a handle. With open sign-up, a stranger could set up a shop and send confirmation emails with their own payment link from the shared sender. Consider invite-only sign-up before turning on order emails widely.
- **Venmo's terms:** personal accounts can't be used for business payments unless the buyer marks the payment as goods and services, or the seller uses a business profile. These links don't mark it.
- **Cash App's terms:** peer-to-peer payments are for personal, non-commercial use. Eligible sole proprietors can enroll in Earn in P2P. Registered businesses, including single-member LLCs, need a Cash App Business Account.
- Both services are for US dollars.

### Legal pages (not edited)

- Privacy: add the saved Venmo username and $cashtag to bakery data. Say that customers who open a payment link go to Venmo or Cash App with the amount and, for Venmo, the order reference, and that those companies' policies apply. Mention that anyone with an order status link can see that order's status, items, date and amount due, and that confirmation emails can include the amount and payment links.
- Terms: "DoughForge doesn't take payment for orders" is still true. Consider adding that bakeries are responsible for the payment handles they enter and for following Venmo's and Cash App's rules.

## Code and tests

- `lib/payments/handles.ts` (rules and links), `service.ts` (roles), `orderStatus.ts` (signed links and the public view).
- `GET` and `PATCH /api/workspace/payments`, the `payment` action on `/api/workspace/inbox`, `app/shop/[slug]/order/[token]/page.tsx`.
- `components/workspace/PaymentHandlesForm.tsx`, `PaymentLinks.tsx`.
- `tests/stores/payment-links.test.ts`, `tests/stores/payments.test.ts`, `tests/stores/shop-chat.test.ts`.
