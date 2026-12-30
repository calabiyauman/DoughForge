# Customer order emails

Confirmation and ready emails use Resend. Staff review the message before sending it for a manual order. If a bakery enables automatic confirmation for fixed-price pickup orders, a confirmation is sent automatically when the order is saved and email is configured. A separate bakery setting enables pickup reminders.

## Configuration

Set `RESEND_API_KEY` and a verified sender in `ORDER_EMAIL_FROM`. If `ORDER_EMAIL_FROM` is empty, DoughForge uses the existing `AUTH_EMAIL_FROM`. `ORDER_EMAIL_DAILY_LIMIT` limits each bakery's attempted order emails per UTC day; the default is 100. `DOUGHFORGE_KILL_SWITCH=email` (or `all`) turns email off.

Reminders also require a configured `CRON_SECRET` and Vercel's scheduled job. The job runs every 15 minutes, using each bakery's time zone to send around noon the day before pickup and 8 AM on the pickup date. Reminders are disabled until a bakery enables them in Shop settings.

## Contents and payment

Messages use the saved order: bakery name, order reference, items, pickup date, window and location. Confirmations and reminders include an order-status link when available. They do not include marketing. Confirmed orders with the bakery's Venmo or Cash App handles can include the amount and those payment links. Sending a link does not verify or collect payment; staff must record money received.

If a customer changes a pickup window through the status link, the saved order and future reminders reflect the new window. Customers must contact the bakery to change a date or location.

## Delivery and retries

The order is saved before an email is attempted. Failure or an unknown provider response does not undo it. A durable record prevents the same automatic confirmation or reminder from being sent twice. An unknown result is not retried automatically. Staff can review and retry applicable manual messages.

Automatic sends share the bakery's daily limit and are also limited per recipient. Resend accepting a message is not proof of delivery. Order email records contain the order ID, kind, state and attempt details; they do not store the recipient or message body. Daily counters expire automatically.
