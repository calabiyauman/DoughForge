# Bakery momentum

Implemented locally, December 26, 2026. No keys, account, database, scheduled job or deployment required.

## What the baker sees

Radar ranks corroborated increases first, followed by corroborated decreases, conflicting signals, other multi-source comparisons, single-source context and unscored topics. Explicit view, posting and reservation sorts still work. Specialty and product filters run before the headline is chosen. Expand a verdict to inspect the counts, query, period, date, exclusion or weight. Saving a topic includes its current comparison.

Planner uses the same current reading for the suggested products for a US occasion. An upcoming date selects an occasion, not a future observation. Planning dates, geography, manual Google Trends links, the occasion calendar, Wikipedia popularity lists, Bluesky samples and saved orders do not vote. Bluesky replaced Reddit as context on December 27, 2026; most samples are capped, so they cannot be compared between periods. See [bakery trends](bakery-trends.md#public-conversation-on-bluesky). All measured signals are geographically unfiltered, **not** searches, unique customers, sales or evidence of demand in a selected US state. No ZIP, account or specialty is sent to these providers.

## Inputs

- [Wikimedia pageviews](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html): human visits to the corresponding English Wikipedia article worldwide. Compare 7 days (Radar can select 14) against the prior equal period, ending two UTC days ago. Require every daily count.
- [Mastodon tag history](https://docs.joinmastodon.org/methods/tags/): uses observed by mastodon.social, including enthusiasts. Compare the last three completed UTC days to the preceding three. An explicit zero is a count, not an outage. An absent, malformed or duplicated required day invalidates the comparison. Not a platform-wide census.
- [Hacker News Search by Algolia](https://hn.algolia.com/api): distinct threads containing matching comments in each interval, not searches, stories or individual commenters. `search_by_date` uses UTC `[start, end)` numeric filters, the comment index, no typo tolerance or prefix search, and only timestamp and thread ID fields. Request one page; reject capped, truncated or malformed results. The same thread counts once per period, never once per reply. This is a small, tech-oriented audience; matches may be ambiguous or miss synonyms. Compare 28 days against 28 days through the same date as Wikipedia to accommodate sparse discussion. Multiword terms are index queries, not guaranteed exact phrases.

The three most recent completed holiday comparisons use the **actual event date** each year (including movable holidays), seven days ending on that date against the preceding seven. Each gets its own forum query, with the same weekly bounds as Wikipedia. No recent tag history is backfilled. The raw views matrix remains Wikipedia-only; historical verdicts identify their actual coverage and often have only one eligible source.

## Calculation and safeguards

1. Only one vote per provider. Keep both counts visible, but exclude a provider if either period has fewer than two observations or the pair totals fewer than 100 views, 8 tag uses or 8 discussion threads respectively. Unavailable is null. No imputation.
2. Round `100 × (current − prior) / (current + prior)` symmetrically to points. This bounded index is **not** percentage growth. The relative maximum weights for reading, posting and discussion are 100, 85 and 65. Multiply by `min(1, total / (2 × minimum))` then round. These are editorial reliability choices, not measured conversion rates.
3. Round the weighted mean over eligible sources only. No votes means no score. Movement starts at ±5 points. A shared direction requires at least two moving that way and none opposing; even a two-to-one split is called conflicting. A sole eligible or sole moving provider, or conflict, gives low confidence. High requires all three moving together and at least 210 combined weight. Other usable comparisons are moderate. Confidence describes agreement, not forecast accuracy.

## Integration and operations

- `lib/trends/momentumFeeds.ts`, `momentum.ts`, `momentumApi.ts`: bounded I/O, scoring and composition. `/api/trends` adds `row.momentum[7|14]` beside existing fields; `/api/trends/planner?holiday=…` adds a parallel `row.momentum[]` in `windows` order. Calendar-only requests still perform no signal lookups.
- `public/trend-momentum.js` and `.css` render Studio via hooks in `studio.html` and `trend-planner.js`. `components/trends/HolidayMomentum.tsx` uses the same API after the workspace specialty filter. The selected region is context only. Reordering preserves original campaign indices.
- Fixed topics and holiday IDs bound work. Coalesce matching current requests per warm instance; cache at most 320 upstream entries for four hours, transport failures for one minute. The public endpoints also use response caching. No distributed rate limiter is implied. Limit each provider to 12 concurrent requests, 60 starts per minute (24 for Mastodon), pause on 403/429 and respect `Retry-After`. Series responses are capped at 32 KiB decoded transfer content and 3.2 seconds. Discussion batches use four concurrent lookups, 2.3 seconds per request and a 6.8-second deadline. Existing Wikipedia holiday batches retain an eight-second deadline. Context feeds are separate.

## Checks

Live public reads on Dec 26 UTC returned dated results for all 12 Radar topics. Six met the two-platform threshold; many small or empty tag/forum samples were excluded. Sourdough had **7,562 vs 6,718** views through Dec 24, **12 vs 19** hashtag uses through Dec 25 and **5 vs 8** distinct threads through Dec 24: conflicting signals, not a shared rise. New Year and Christmas each returned four windows per product. For the Jan 1, 2026 bagel week, **5,499 vs 5,458** views and only **2 vs 2** threads correctly produced a Wikipedia-only verdict. These examples are point-in-time verification, not runtime fixtures.

Studio checked with live public readings in separate storage-disabled loopback previews at desktop and 360/375 px widths. Verified filtering, span changes, agreement/conflict, expanded dates and source counts, and the correct draft after reordering. No signed-in or database-backed session was used. Run `npm run typecheck` and `node --import tsx --conditions=import --test tests/cross-platform-trends.test.ts tests/trend-planner.test.ts tests/trends-intelligence.test.ts tests/bakery-specialties.test.ts tests/public-demo-regression.test.ts`.
