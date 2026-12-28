# Bakery sales import

Owners and managers can bring in a CSV export from a register or a spreadsheet on `/workspace/sales/import`. Nothing is saved until they check a preview and choose **Import**.

## What a bakery sees

1. Choose a CSV file (up to 3 MB and 10,000 rows) or paste the text.
2. Check the matched columns. Item, quantity and sales amount are required. Any match can be changed by hand.
3. If the file has no date column, choose the first and last day it covers.
4. If dates such as 03/04/2026 could be read two ways, choose the date order. DoughForge never guesses.
5. If the file mixes kinds of row, choose which to count. If some rows look like totals, say which ones are.
6. If the bakery has more than one location, say which one the file is for. If the file has a location column, match each name in it instead.
7. Check the preview: rows that can be read, rows that can’t and why, the date range, totals, the new sales for each location, refunds and duplicates.
8. Choose **Import**. If the file, the choices or the saved sales changed since the preview, a new preview is shown instead.

## What is accepted

- Quoted values, commas and line breaks inside quotes, BOM, Windows or Unix line endings, and report titles above the header.
- Currency symbols, thousands separators, negatives written as `-3`, `3-` or `(3)`, and part quantities up to 4 decimals. European decimals such as `1.234,50` are rejected with a reason.
- Year-first, month-first, day-first and month-name dates.
- Refunds, either as negative rows or as rows whose event type is a refund. Rows named exactly “Total”, “Subtotal” or “Grand total” are rejected.
- The original `item,quantity,revenue,date` format.

Sales amounts default to net sales when that column exists, and the preview names the column used.

**Not checked against real exports.** The Square Item Detail headers come from community sources. Toast's headers are unknown. Test one real file from each before promising support.

## Toast

The import form has a short “Using Toast? Start here” guide. From Toast's support pages: Product mix (Reports, Menus, Product mix) downloads as Excel or CSV for any date range, is organised by menu, group, item and modifier, leaves out service charges, and counts refunds on the original sale date. Nightly exports include Item Selection Details and Product Mix (All Items), one business day per location.

The file's exact headers and layout are **unverified**, so the importer asks instead of guessing:

- **Dates.** A file with no date column needs its first and last day. One day at a time gives daily sales. A longer range stays one total.
- **Row types.** If a row type or modifier column is matched, each kind of row is listed with its count and sales total. Nothing is imported until the user picks which to count. Up to 20 kinds.
- **Possible totals.** In a file without dates, a row whose quantity and sales both equal the rows under it is listed as a possible menu or group total. Any row named like a total is listed too. The user ticks the real ones. A product such as “Total Eclipse Cake” can be kept.
- **Excel.** An `.xlsx` or `.xls` file gets a message explaining how to download CSV instead.
- **Refunds.** Toast can change an earlier day after it was imported. Importing that day again can count sales twice, and the preview warns about it.
- **Several locations.** Import each location's file separately and choose its location. If one file covers both and has a location column, match the names. If it covers both without one, the sales can't be split.

A group row that doesn't add up to its items, for example because modifiers are priced separately, isn't detected. Compare the file total with Toast before importing.

### Testing a real Product Mix export from two locations

Not done yet. Use a test bakery with two locations and a throwaway database, not the live one. Keep the real files out of this repository, because it is public.

Get the files:

- [ ] One closed day, as CSV, for location A. The same day for location B.
- [ ] The same day with both locations selected, if Toast allows it.
- [ ] One full week for location A.
- [ ] A day with a refund, a discount, a modifier with its own price and an open or custom item.
- [ ] Write down Toast's own item count and net sales for each file.

Read the headers:

- [ ] Copy the exact header row and any title lines above it into this page, with no sales figures.
- [ ] Is there a location column? What is it called, and does it hold a name or a number?
- [ ] Is there a date column, or only the dates chosen for the report?
- [ ] Which sales columns are there (gross, net, discounts), and does the importer pick net?
- [ ] Are menu, group, item and modifier rows mixed together? Is there a column that says which is which?

Import and compare:

- [ ] File A for location A: the items and sales match Toast's totals.
- [ ] File B for location B: products that sold the same at both are imported, not skipped.
- [ ] File A for location A again: nothing new to import.
- [ ] File A for location B by mistake: the preview warns that the same file is saved for location A.
- [ ] The combined file, if there is one: each name is matched, and rows already imported from A and B are flagged.
- [ ] The week after the single day: the preview warns that those dates already have sales.
- [ ] The refund day: refunds reduce the total by the same amount as in Toast.
- [ ] Reports, for that day's dates: A plus B equals All, and both match Toast.

Then add the real headers to `lib/workspace/salesCsv.ts` with a made-up test file in the same layout, and change the Toast wording on the import page.

## Locations

Each saved sale can hold the ID of a location in the bakery profile.

- **One location.** It is saved without asking. Older sales count as that location.
- **More than one.** The import waits until a location is chosen. A location column is matched by name when the names are the same; anything else is asked. Rows can also be left out. The file's own location names are not saved.
- **Older sales** stay as they are and show as "No location recorded".
- **Earlier imports**, on the same page, sets the location for a whole import. Rows saved at the same moment are one import. It isn't offered for a Square import, for a file that covers more than one location, or for two files saved at the same moment, and the page says why. Setting a location never changes a total.
- **A location removed from the profile** keeps its sales, shown as "Locations you removed".
- **Square** sales keep the location chosen for them when syncing.
- Locations are included in the backup file and in a restore.

## Duplicates

| Situation | Result |
| --- | --- |
| Same transaction and line already saved for the same location | Skipped |
| Same file imported again for the same location | Skipped |
| Identical rows from another location's file | Imported. If the whole file is the same, the preview says so |
| No transaction ID, but the row matches one from another import for the same location | Shown as a possible duplicate, skipped unless the user includes them |
| The row matches a saved sale with no location | Shown as a possible duplicate, skipped unless the user includes them. The preview suggests setting the location of the earlier import instead |
| Identical rows inside one file | All kept, and mentioned in the preview |
| New row for an item that already has sales on that date | Imported, with a warning that an updated export could count twice |

A connected Square account saves its sales through the same duplicate check. Transaction IDs are trusted across a file and a sync only when they are equal. Otherwise both sides warn about shared dates. See [Bakery connections](bakery-connections.md#sales-counted-twice).

Each row's ID is a SHA-256 hash that includes the bakery ID, so it doubles as the unique key. Two imports running at once can't save the same sale twice, because MongoDB's `_id` is always unique. No new index or migration is needed. Older rows have random IDs and are matched by their contents.

If a register export corrects a row that has no transaction ID, the corrected row looks new. The preview warns about this but can't tell which row is right.

## Privacy

Customer, staff, card and payment ID columns can't be chosen and are never saved. Transaction and line IDs are used only to make the hash. The raw IDs are not saved or sent back to the browser.

## Reports

- Refunds reduce quantity, revenue and cost. A refund assumes the item's cost is recovered too, so a thrown-away return should also be recorded as waste.
- Totals that cover several days keep their period. They count in all-time totals but not in 7-day, 30-day or chosen-date figures they only partly overlap. The screen gives the amount left out.
- See [Bakery local reporting](bakery-local-reporting.md) for periods and the location comparison.

## Code

- `lib/workspace/salesCsv.ts`: reads the file. `lib/workspace/salesImport.ts`: duplicate keys and the preview. `lib/workspace/salesLocations.ts`: which location a sale belongs to, and earlier imports.
- `POST /api/workspace/sales/preview`: preview only. `POST /api/workspace/sales`: needs the preview's `confirm` value. `PATCH /api/workspace/sales`: sets the location of one earlier import. Owners and managers only.
- Tests: `tests/stores/sales-import.test.ts` and `tests/stores/sales-report.test.ts`, against the memory store and an in-process stand-in for MongoDB. Also tried in a browser against a throwaway local MongoDB server.
