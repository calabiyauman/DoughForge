# Bakery connections

`/workspace/connections` is where a bakery owner links outside accounts. Added December 27, 2026.

**Status: ready for a sandbox test. Not tried against Square yet.** The code follows Square's reference pages for version 2026-12-16 and has only run against an invented Square and a stand-in for MongoDB. Real accounts stay off until someone sets `SQUARE_PRODUCTION_ENABLED=true`, which should wait until every step in [Sandbox test](#sandbox-test) has passed.

| Service | What the page offers |
| --- | --- |
| Square | A Connect button once setup is complete, labelled as a test in the sandbox. Otherwise “Not available yet” and the CSV upload |
| Toast | No button. Toast restaurants add approved partners inside Toast Web, and DoughForge isn't one. Links to the Product mix upload |
| Facebook, Instagram | **Connect Facebook & Instagram** for the Page connection, and a separate Instagram profile button, once setup is complete. Otherwise “Not available yet”. See [Facebook and Instagram connections](facebook-instagram-connections.md) |
| Google Business Profile | “Not available yet” and the manual way to do it |

Names are plain text. No logos are used, because the brand rules haven't been checked.

## Who can do what

| | Owner | Manager | Employee |
| --- | --- | --- | --- |
| See the plain status | Yes | Yes | Yes |
| See the account name | Yes | No | No |
| Connect, confirm, disconnect | Yes | No | No |
| Choose locations and sync | Yes | Yes | No |

## Connecting

1. The owner sees what is read, stored and for how long, and ticks a box to agree.
2. DoughForge sends them to Square with a random value. Only its hash is saved. It lasts 10 minutes and works once.
3. On return, the person, session, membership, owner role, environment and return address must all match. Both read permissions must have been granted. If anything is wrong, the new access is given back.
4. The owner sees the account name and confirms it within 30 minutes. Only then is it connected.

One Square account can serve one bakery. A second bakery is refused, told why, and shown nothing about the first. Its attempt is cancelled without ending the first bakery's access.

## Access keys

- Encrypted with AES-256-GCM, a new random nonce each time and a key version. They're bound to the bakery, service, environment and connection, so a copied record won't open elsewhere.
- The encryption key is separate from every other secret. If it's missing, malformed or the same as `BETTER_AUTH_SECRET`, connections are off.
- They never go to the browser, the assistant, exports, logs or error messages. Logs name only the type of error.
- **Renewal:** on use, and by a daily job, once they're six days old. Square recommends seven days or less. One renewal runs at a time per connection.
- **Refused renewal:** the connection says “Needs reconnecting”. The daily job keeps trying until the access expires, so a brief setup mistake can recover. **An outage** isn't treated as a refusal.
- **To change the key:** put the new one first and keep the old one after a comma, for example `v2:…,v1:…`. Remove the old one after every connection has renewed, about a week.

## Disconnecting, deleting and restoring

Disconnecting stops syncs, asks Square to end access, then deletes the keys. If Square doesn't confirm, the owner is told to remove DoughForge in Square too. Imported sales stay.

Deleting a bakery or restoring a backup does the same first. A backup holds no keys, so the owner must connect again after a restore. As with other bakery history, both also remove the connection history.

## Syncing sales

Someone chooses up to 31 days and which Square locations to include, checks a preview, then imports. Square is read again at import, and any difference needs a new check. Nothing syncs by itself.

- **Saved:** item name, quantity, amount and date, plus a mark that the row came from Square. The variation name isn't saved, the same as a CSV.
- **Discarded:** Square sends customer, recipient, note, staff and card fields along with an order. `squareReads.ts` picks out only what is needed, so they aren't saved, shown or logged.
- **Amount:** gross sales minus discounts. Tax, tips and service charges are left out, which matches the “Net sales” column the CSV upload prefers. A fully discounted item is saved with its quantity and $0.
- **Refunds and exchanges:** Square makes a refund an order of its own. It is saved as a negative row on the day of the refund, even if the sale was earlier or was never imported. An exchange saves both sides.
- **Custom amounts** have no product. They are saved with no units as “Custom amount (no item)” or “Custom amount refund (no item)”, shown apart in the preview, counted in totals, and left out of product recommendations. Any name staff typed is discarded. A custom refund of a taxed sale can include the tax, because Square doesn't split it.
- **Left out and counted:** gift card sales and top-ups, lines not in US dollars, product lines with no name or one over 160 characters, and refunds where Square lists nothing returned.
- **Dates:** the calendar day the order was completed, by the clock at that Square location. A bakery that closes after midnight will see late sales on the next day. Square's own “close of day” setting isn't used.
- **Late orders:** sales made while a register was offline can take up to 72 hours to reach Square. The page says so and gives a date to sync again. The pages don't say whether such an order is dated when it was made or when it arrived.
- **Locations:** each Square location is matched to one of the bakery's, and its sales keep that location in Reports. Sales synced before December 27, 2026 have none. Syncing them again adds nothing and doesn't fill it in. Only US dollar locations with a time zone can be chosen.
- **Limits:** 31 days, 10,000 lines and about 35 seconds of reading. Beyond that the user is asked to choose fewer days.

### If Square sends something unexpected

Every field used is checked. A missing amount is never treated as zero. One order that doesn't fit stops the whole sync, nothing is saved, and the message names the field, such as “order line quantity”. The server log has the same name and nothing Square sent.

| Square's answer | What happens |
| --- | --- |
| 401 or 403 | “Needs reconnecting” |
| 429 | Two more tries, waiting up to 5 seconds each, then “wait a minute” |
| 5xx, or no answer | “Try again in a few minutes”. The connection stays |
| Anything else | Stops, and names the field |

### Sales counted twice

A repeated or overlapping sync adds nothing twice, even if the location's time zone was corrected in between. A CSV and a sync of the same sales match only if the file has the same order and line IDs as Square's connection. **Nobody has checked that yet.** So if those days already have sales from anywhere else, for the same location or with no location recorded, the preview warns and the import needs an extra confirmation. Importing a file for days already synced shows a warning too.

## Importing the business profile

Owners and managers can fill in [Business settings](business-settings.md) from a connected account. It reads the locations with the permissions already granted: name, description, phone, email, website, address, hours and social links. Closed locations are left out, and with several open ones the user picks one. Nothing is saved until they confirm. The agreement shown before connecting now mentions contact details and hours.

Square's `BusinessHoursPeriod` reference confirms `day_of_week` and `start_local_time`. It documents the end time in the same format, but its name was cut off in the page we read, so `end_local_time` still needs the sandbox check. Times may have a one-digit hour, such as `8:30:00`. If Square sends another shape, the hours are treated as unclear.

## Setup

| Name | Value |
| --- | --- |
| `SQUARE_ENVIRONMENT` | `sandbox` or `production`. No default |
| `SQUARE_PRODUCTION_ENABLED` | `true` to allow `production`. Leave empty until the sandbox test has passed. Not needed for the sandbox |
| `SQUARE_APPLICATION_ID`, `SQUARE_APPLICATION_SECRET` | From the same Square environment. Sandbox values start with `sandbox-` |
| `CONNECTIONS_ENCRYPTION_KEY` | `v1:` and 32 random bytes in base64 |
| `BETTER_AUTH_URL` | Already used for sign-in. The return address is built from it, never from the request |
| `CRON_SECRET` | Already used by the event job. Needed for renewals |

Make a key with:

```bash
node -e "console.log('v1:' + require('crypto').randomBytes(32).toString('base64'))"
```

The address to register in Square is `BETTER_AUTH_URL` followed by `/api/workspace/connections/square/callback`. Production needs HTTPS and can't be localhost. The sandbox also accepts `http://localhost:3000`.

Use separate keys and databases for sandbox and production. A connection made in one is never used with the other, but **imported sandbox sales look like any other sales and can't be removed one by one.** Deleting the bakery is the only way to clear them.

`DOUGHFORGE_KILL_SWITCH=connections` stops connecting, syncing and renewing. Disconnecting still works.

## Sandbox test

Use a database with no real bakeries in it, and a bakery made for the test. For each step, compare with the Square Sandbox dashboard.

1. Connect, press Deny once, then connect again and confirm the account name.
2. Sync a day with a plain sale, a discounted sale with tax, two of one item, and a custom amount. Amounts should be before tax and after the discount.
3. Refund one item, and refund part of another sale as an amount. Sync again. Only the refunds should be new.
4. Sync the same days once more. Nothing should be new.
5. Sell something late in the evening and check its date.
6. In Business settings, import from Square. Compare the hours, address and links with the location in Square.
7. Disconnect, and check DoughForge is gone from the test account's connected apps.

If a step stops with “something we don't recognise”, note the field it names. The page copies this was written from had some field names cut short, so `total_discount_money`, `total_tax_money` and `gross_return_money` are the likeliest to need a fix.

Not covered by the reference pages, so check these too:

- Whether a returned item's gross amount still includes tax that is part of the price. The code works it out from the line total.
- Whether voided items appear in a completed order at all.
- The exact type name for gift cards. The code expects `GIFT_CARD` and stops on any other.
- Whether an item-by-item refund can be made in the sandbox. If not, try one small real sale and refund before relying on production.

## Records

| Collection | Contents | Kept |
| --- | --- | --- |
| `bakeryConnections` | Account ID and name, permissions requested, status, encrypted keys, chosen locations, last sync | Until disconnected. Unconfirmed ones about 2 days at most |
| `connectionStates` | Hashed sign-in attempts | 10 minutes |
| `connectionAccounts` | Which bakery an account belongs to | Until disconnected |
| `connectionAudit` | Who connected, cancelled, disconnected or synced, when, and the result | 24 months |

The permissions saved are the ones Square says it granted. Square describes that check only for production, so if the sandbox doesn't answer it, the list is what was requested.

## Code and tests

- `lib/connections/`: `service.ts` (rules), `square.ts` (setup and Square's sign-in calls), `squareReads.ts` (checks and reads Square's replies), `squareSync.ts` (sales), `vault.ts` (encryption), `store.ts` (records).
- `GET /api/cron/connection-renewals`: the daily job at 09:00 UTC, in `vercel.json`. It starts with the next deployment and does nothing while Square is unavailable.
- `tests/connections-config.test.ts`, `tests/stores/connections.test.ts`, `tests/stores/square-reads.test.ts` and `tests/stores/square-sync.test.ts` use an invented Square that follows the reference pages and an in-process stand-in for MongoDB.

## Google Maps listing

Owners can link a Google Maps listing to view it. That link is separate from connected accounts and doesn't import details. See [Google Places](google-places.md).
