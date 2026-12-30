# Demo booking

## December 27, 2026

After someone joins the early access list, the page confirms it and plays a short confetti burst. Then a window repeats that confirmation and offers them a demo: "Want a quick demo?" They pick a day and time or choose **No thanks**. They are already on the list by then, so closing the window loses nothing, and a button lets them open it again. Their thank-you email also has a **Book a demo** link, which opens the same choices at `/book-a-demo` for 30 days. Scheduling is built in and uses no outside booking service.

## Setting your hours

There are no hours until you add some, so nobody can book you by surprise. Until then, or when every time is taken, the window offers **Ask for a demo** instead. Those requests appear at the top of **Demos**.

1. Sign in and open `/admin/demos`, then **Set your demo hours**.
2. Under **Weekly hours**, choose **Add hours** for each day you give demos. A day can have several sets, such as 9 to 12 and 1 to 4.
3. Check the time zone.
4. Choose video or phone. A video demo needs a link, and everyone who books gets the same one. For a phone demo, visitors are asked for their number.
5. Add any days off, then **Save**.

| Setting | Starts as | Allowed |
| --- | --- | --- |
| Time zone | America/New_York | Any |
| Demo length | 30 minutes | 10 to 240 |
| Gap between demos | 15 minutes | 0 to 240 |
| Least notice | 24 hours | 0 to 336 |
| How far ahead | 21 days | 1 to 90 |

Changes don't affect demos already booked. They keep their time, length and link.

## Managing demos

`/admin/demos` shows people waiting for a time, demos coming up, and past or cancelled ones. You can:

- **Set a time** for someone waiting, or **Move** a demo. Any future time works, even outside your hours, unless it overlaps another demo.
- **Cancel** a demo. The visitor is emailed. Closing a request that has no time sends nothing.
- Mark a past demo as done or a no-show.
- Keep a private note. Visitors never see it.

Each demo shows whether the latest email was sent. If it wasn't, contact the person yourself. Changes are in the admin log. The overview lists demos in the next 24 hours and people waiting.

## For visitors

- Times are shown in the visitor's own time zone, with its name.
- After booking they see the time, how the demo happens and an **Add to calendar** file.
- Their own link opens `/your-demo`, where they can change the time or cancel. Opening it changes nothing; each change needs a button. It stops working for changes once the demo starts.
- If email is off or fails, the demo is still booked. The page says the email couldn't be confirmed and gives them the link.

## Emails

| When | To the visitor | To hello@doughforge.com |
| --- | --- | --- |
| Joined early access | Yes, with a link to book. See [Public demo and early access](public-demo-and-early-access.md) | No |
| Asked for a demo | None. The page says we'll email them | Yes |
| Booked or moved by the visitor | Yes, with a calendar file and their link | Yes |
| Cancelled by the visitor | Yes | Yes |
| Booked, moved or cancelled by you | Yes | No |

They use the same Resend sending as password reset: `RESEND_API_KEY`, `AUTH_EMAIL_FROM` and `BETTER_AUTH_URL`. No new settings were added. Replies go to the address in `lib/earlyAccess/contact.ts`. Demo emails count towards the day's total that early access confirmations stop at, but are never held back by it. Each email has its own idempotency key, so a repeat isn't sent twice. `email` in `DOUGHFORGE_KILL_SWITCH` turns them off.

The visitor's email leaves out the name and bakery, because anyone could have typed them. These emails are about the demo only. Don't add marketing to them.

## How it works

**No double booking.** Every booking or move takes the next number in a sequence, saved on the demo as `turn`, and a unique index in MongoDB allows each number once. A server reads the latest number, then the times already taken, then saves. If anyone took a time in between, the number is gone, the save fails, and it checks again. A unique start time would be simpler but would miss demos that only partly overlap. This was also run against a real local MongoDB server: 40 rounds of 18 people booking 3 times at once from 6 connections, and each time went to one person.

**Clock changes.** Hours are saved as local times with a time zone and turned into exact times for each date. Demos stay at your local time when clocks change, and a time that doesn't exist that day isn't offered.

**Links.** All are signed with `BETTER_AUTH_SECRET` and made for one purpose. The booking window's token lasts 60 minutes and makes one demo. It holds only what that visitor typed. The link in the thank-you email lasts 30 days and also makes one demo. It holds a scrambled form of the email, not the email, name or bakery. The person is looked up when it's used, so it stops working if they're removed from the list. An expired, changed or removed link gives one message, which points back to the form. Tokens in links come after a `#`, so they don't reach server logs.

**Privacy.** Using someone else's email never shows their bookings or details. Limits:

| Limit | Amount |
| --- | --- |
| Upcoming demos for each email | 2 |
| Booking tries for each email | 5 a day |
| Bookings, moves and cancellations from one connection | 10 an hour |
| Looking at times or a demo from one connection | 60 an hour |
| Bookings and requests in total | 100 a day |

The first two give the same message, so it doesn't prove that an email has a demo. The limit is 2 rather than 1 because a stranger could otherwise learn something from a single refusal.

**Storage.** `demos` and `demoSettings`, site-wide and not part of any bakery. A demo is deleted 12 months after its date, or after it was asked for. Deleting someone from the early access list deletes their demos too, and is refused while one is coming up.

**Turning it off.** `demo-booking` in `DOUGHFORGE_KILL_SWITCH` stops booking, moving and cancelling online. Closing the early access form stops new bookings, but people can still change or cancel theirs.

**Accounts.** Joining, booking and asking never create an account.

## Database problems

The live site couldn't reach MongoDB, and pages hung until Vercel's 10-second limit, because the driver waits 30 seconds by default. `lib/workspace/mongo.ts` now stops looking for a server after 5 seconds. This applies everywhere, including the workspace, sign-in and scheduled jobs. During a database failover, which can last longer than that, requests fail sooner than before and work when tried again. The early access form, demo booking, unsubscribe page and `/api/workspace/health` also have an 8-second limit of their own, so they answer with a clear message. This makes failures clear; it doesn't fix the connection. That is usually Atlas network access or the `MONGODB_URI` setting.

## Not built

Reminder emails, calendar sync, several hosts, and bulk marketing email.

## Tests

`tests/stores/demo-booking.test.ts`: hours, notice, days off and clock changes; several people choosing one time at once; overlaps; tokens that are expired, changed or made for something else; moving and cancelling; asking without hours; phone numbers; limits; email failures; what replies reveal; owner actions; and the health check without a database. `tests/stores/early-access-confirmation.test.ts` covers the emailed link: booking, asking without hours, expiry, changes and removal. `tests/stores/admin.test.ts` checks that only the owner can use the admin pages and actions.
