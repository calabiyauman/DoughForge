# Customer order emails

Staff can email a customer when they confirm an order or mark it ready. Nothing is sent unless a person reviews the email and chooses to send it. Off by default. No real email has been sent, and the live email service has not been tested.

## Turning it on

Emails go through [Resend](https://resend.com). You need your own Resend account, an API key and a verified sending domain.

| Variable | Meaning |
| --- | --- |
| `RESEND_API_KEY` | Server-only API key |
| `ORDER_EMAIL_FROM` | Verified sender, such as `Bakery Orders <orders@your-domain.com>` |
| `ORDER_EMAIL_DAILY_LIMIT` | Emails one bakery may try to send per UTC day, 0 to 9999. Default 100 |

If the key or sender is missing or invalid, email stays off. `DOUGHFORGE_KILL_SWITCH=email` (or `all`) also turns it off. Orders can still be confirmed and marked ready, and the screen says no email will be sent.

All bakeries share one sender. Replies go to the bakery's own business email from Business settings, if one is saved. Without one, the email tells the customer that replies may not reach the bakery.

## What staff see

- Choosing **Confirm** or **Ready** on `/workspace/shop` shows the recipient, reply address, subject and full text, with a button to send, a button to continue without email, and **Cancel**.
- The assistant's review card shows the same preview and choices.
- After the change, the order shows whether its email was sent, failed or is unknown. An email that wasn't sent can be reviewed and sent from there while the order still has that status.
- Nobody can edit the text. Employees can send the ready email only. Owners and managers can send both.

## What the email says

Bakery name, customer name, short order reference, items and quantities, date, and pickup location. Delivery orders say “ready for local delivery”. It never includes phone numbers or order notes, and has no marketing. It includes no prices or payment status, with one exception: if the bakery saved [Venmo or Cash App](venmo-cash-app-payments.md), the confirmation email adds the amount due, those payment links and the order status link.

Customers type their own names, so a name that looks like a link or contact is replaced with “Hello,”. HTML is escaped, line breaks can't reach the subject or addresses, and a plain-text version is always included.

## Sending rules

1. The browser returns only a fingerprint of the email it showed. The server builds the email again from the saved order. If anything differs, nothing is saved or sent and the user reviews it again.
2. The order change is saved first. An email problem never undoes it.
3. One record per order and email kind is saved before sending, so simultaneous confirmations send one email.

| Result | Meaning | What happens next |
| --- | --- | --- |
| Sent | Resend accepted it. This doesn't prove delivery | Can't be sent again |
| Failed | It definitely wasn't accepted, or the daily limit was reached | A person can send it again |
| Unknown | Timeout, server error or interruption. It may have been sent | Never retried automatically. A person can send it again after a warning |

A retry after an unknown result reuses the same idempotency key. Resend keeps keys for 24 hours, so within that time it should recognise the duplicate. Later, the customer could get two.

## Records

- `orderEmails`: bakery, order, kind, state, attempt, who sent it, Resend's message ID and times. No recipient, subject or text. No expiry, because the record prevents a second send.
- `orderEmailLimits`: daily counts, removed automatically after about two days.
- Both are cleared when a bakery is deleted or restored, and are left out of backups. After a restore, DoughForge no longer knows which emails were sent.

## Code

- `lib/orderEmail/`: `template.ts`, `service.ts`, `resend.ts` (provider), `log.ts` and `mongo.ts` (records), `config.ts`.
- `PATCH /api/workspace/requests/[id]` accepts an optional `emailFingerprint`. `GET` and `POST /api/workspace/requests/[id]/email` preview and send.
- Tests: `tests/order-email.test.ts` and `tests/stores/order-email.test.ts`, with a fake provider and an in-process stand-in for MongoDB.

## Not included

Delivery and bounce tracking, unsubscribe links (these are order notices, not marketing), text messages, editing the text, and separate sender addresses per bakery.
