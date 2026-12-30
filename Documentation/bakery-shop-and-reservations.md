# Bakery shops and pickup orders

A bakery's shop uses its own name, logo, colors, product photos and location details. Customers can browse and send a request without an account. Products can have a fixed price or a starting price. Custom-price and delivery orders remain requests for the bakery to review.

## Shop and sample

- `/shop` is a fictional sample. It shares the demo workspace's product names, prices and notice periods, but its interactions never submit a real order or payment.
- `/shop/[slug]` is the bakery's public shop. A product link with `?product=ID#product-ID` supplies product-specific sharing metadata.
- The catalog supports weekly availability days, first and last pickup/delivery dates, and a last day to order. Existing seasonal visibility and shop open/close dates are still supported. The server checks these dates in the bakery's time zone.
- Each location can have pickup-window labels and an overall daily limit across product quantities. Product-specific location limits remain in force. A limit of zero means unlimited.
- Customers can opt into a waitlist. Remaining counts are shown only when the bakery enables them and the customer chooses a date and location. They are a snapshot, not a hold.
- A bakery can enable automatic confirmation for a pickup cart made entirely of fixed-price products. The customer must see the current prices. Other carts go to the normal request queue. Bakery owners should enable this only if displayed prices include applicable taxes and charges.
- No card payment is collected. The bakery's existing Venmo and Cash App links appear on confirmed order pages when configured. Payment is recorded only when staff mark it received.
- A saved order receives a reference and, when link signing is configured, an order status link. It stays available when the owner closes new ordering. Before the pickup date, customers can use that link to change the window to another window configured for the same location. They must contact the bakery to change the date or location.

## Capacity and records

Public orders and waitlist promotions serialize capacity checks per bakery and date using a MongoDB transaction. This protects the combined item and location limits when customers order at the same time. An automatically confirmed order and its unpaid invoice are created in the same transaction. MongoDB must support transactions, such as an Atlas replica set. If it does not, orders fail closed.

The shop stores pickup window, location and date with the order. Staff see the window in the order inbox, and it appears in confirmation and reminder emails. Production lists continue to use confirmed and ready orders.

## Email and reminders

Automatic order confirmations run only for fixed-price orders the bakery opted to confirm automatically. Staff still review and choose whether to send confirmation and ready emails for manual requests. If sending fails, the order remains saved and the customer is told to keep the status link or contact the bakery.

The bakery can separately enable pickup reminders. A scheduled job checks every 15 minutes and sends around noon on the day before pickup and around 8 AM on pickup day in the bakery's time zone. It sends only for confirmed or ready pickup orders and checks the order again before sending. One durable record per order and reminder type prevents automatic duplicates, including after an unknown delivery result. Existing daily bakery email limits and a per-recipient limit apply.

Email requires `RESEND_API_KEY` and either `ORDER_EMAIL_FROM` or the existing `AUTH_EMAIL_FROM`, with a verified sender. Scheduled jobs require `CRON_SECRET` in Vercel. Enabling the reminders setting alone cannot send emails if those services are not configured.

## Measurement and scope

A bakery's configured Meta pixel can receive consent-gated ViewContent, AddToCart, InitiateCheckout and Lead events. A request or an unpaid order is not reported as a Purchase. Demo activity does not send bakery events. First-party page and order counts continue to use the existing analytics.

The reports page summarizes confirmed order value, staff-recorded payments, and product quantities by location. Order value is an estimate, not profit; payments do not include unrecorded transactions or refunds.

Online card checkout, automatically verifying external payments, slot-specific capacity, delivery scheduling, and automatic recurring customer subscriptions are not included. Weekly availability repeats the menu schedule; it does not create recurring customer orders.
