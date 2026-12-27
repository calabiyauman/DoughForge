# Bakery sales import

Owners and managers can bring in a CSV export from a register or a spreadsheet on `/workspace`. Nothing is saved until they check a preview and choose **Import**.

## What a bakery sees

1. Choose a CSV file (up to 3 MB and 10,000 rows) or paste the text.
2. Check the matched columns. Item, quantity and sales amount are required. Any match can be changed by hand.
3. If the file has no date column, choose the first and last day it covers.
4. If dates such as 03/04/2026 could be read two ways, choose the date order. DoughForge never guesses.
5. If the file mixes kinds of row, choose which to count. If some rows look like totals, say which ones are.
6. Check the preview: rows that can be read, rows that can’t and why, the date range, totals, refunds and duplicates.
7. Choose **Import**. If the file, the choices or the saved sales changed since the preview, a new preview is shown instead.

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
- **Several locations.** Identical rows from two locations' files look like duplicates and are skipped unless the user includes them. Imported sales don't record a location.

A group row that doesn't add up to its items, for example because modifiers are priced separately, isn't detected. Compare the file total with Toast before importing.

## Duplicates

| Situation | Result |
| --- | --- |
| Same transaction and line already saved | Skipped |
| Same file imported again | Skipped |
| No transaction ID, but the row matches one from another import | Shown as a possible duplicate, skipped unless the user includes them |
| Identical rows inside one file | All kept, and mentioned in the preview |
| New row for an item that already has sales on that date | Imported, with a warning that an updated export could count twice |

A connected Square account saves its sales through the same duplicate check. Transaction IDs are trusted across a file and a sync only when they are equal. Otherwise both sides warn about shared dates. See [Bakery connections](bakery-connections.md#sales-counted-twice).

Each row's ID is a SHA-256 hash that includes the bakery ID, so it doubles as the unique key. Two imports running at once can't save the same sale twice, because MongoDB's `_id` is always unique. No new index or migration is needed. Older rows have random IDs and are matched by their contents.

If a register export corrects a row that has no transaction ID, the corrected row looks new. The preview warns about this but can't tell which row is right.

## Privacy

Customer, staff, card and payment ID columns can't be chosen and are never saved. Transaction and line IDs are used only to make the hash. The raw IDs are not saved or sent back to the browser.

## Reports

- Refunds reduce quantity, revenue and cost. A refund assumes the item's cost is recovered too, so a thrown-away return should also be recorded as waste.
- Totals that cover several days keep their period. They count in all-time totals but not in 7-day or chosen-date figures they only partly overlap, and the screen says so.

## Code

- `lib/workspace/salesCsv.ts`: reads the file. `lib/workspace/salesImport.ts`: duplicate keys and the preview.
- `POST /api/workspace/sales/preview`: preview only. `POST /api/workspace/sales`: needs the preview's `confirm` value.
- Tests: `tests/stores/sales-import.test.ts`, against the memory store and an in-process stand-in for MongoDB. Not run against a real MongoDB server.
