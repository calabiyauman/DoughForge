# Bakery trends intelligence

Experimental milestone 3 slice for the public studio Trends page. DoughForge now shows bakery-supply signals next to customer-demand signals. These readings are public samples, not local sales and not full internet coverage.

## Where it appears

- Studio: `/studio.html#trends`
- API: `/api/trends`
- Bakery posting sample: `/api/bakery-discovery`

Radar, Social discovery, and Watchlist stay in place. Radar now labels customer reading separately from bakery posting, and adds seasonal, weather, and popularity context.

## Tracked topics

The original 12 topics are unchanged:

- Cinnamon rolls, sourdough, croissants, chocolate chip cookies
- Cheesecake, cupcakes, bagels, macarons
- Tiramisu, carrot cake, brownies, gingerbread

No topics were added in this slice.

## Customer-demand signals

| Source | What it measures | Auth |
| --- | --- | --- |
| English Wikipedia pageviews | Daily human visits to each topic article, worldwide, 28 days ending two UTC days ago | Public Wikimedia API |
| Wikipedia top and most-read lists | Whether bakery or occasion titles appeared among widely read English Wikipedia pages | Public Wikimedia / Wikipedia REST |
| Public Reddit search JSON | Recent public posts for each topic over 7 days, when the endpoint is reachable | Public JSON, no key |
| Bakery occasion calendar | US bakery occasions and lead windows in `America/New_York` | Local calendar, always available |
| Open-Meteo forecast | 7-day weather for a default Johnsonburg, PA demonstration point | Public, no key |

Google Trends remains a manual outbound link. It has no official public API, and unofficial access was blocked during this work, so DoughForge does not scrape it or invent Trends numbers.

Reddit is attempted with an honest DoughForge User-Agent. If Reddit returns 403 or another error, the topic row stays and the discussion sample is marked unavailable.

## Bakery-supply signals

| Source | What it measures |
| --- | --- |
| Mastodon hashtag history | Six complete days of public hashtag uses on mastodon.social |
| Mastodon tag timelines | `/api/bakery-discovery` still samples `#baking`, `#bread`, `#dessert`, `#cookies`, and `#cake` |

These feeds show what some bakeries and enthusiasts are posting. They are not a census of Instagram, Facebook, or TikTok.

## Provenance, sample size, and unavailable states

`/api/trends` still returns `rows[].views`, `rows[].social`, `viewsEnd`, and `socialEnd` so older studio caches keep working. It also returns:

- `customer.wikipedia`, `customer.reddit`, `customer.seasonal`
- `bakery.mastodon`
- `pattern` with `spike`, `seasonal`, `mixed`, `steady`, or `unavailable`
- `confidence` with level, reason, available sources, and attempted sources
- `sources[]` covering customer, bakery, and context feeds
- `demand.occasions`, `demand.weather`, and `demand.popularReading`

If a source fails, the row remains and that source is `unavailable` with a reason. Missing values are not replaced with estimates.

## Spikes and seasonal patterns

The classifier is intentionally simple:

- **Seasonal**: the topic is inside a listed occasion window, such as gingerbread around Christmas
- **Spike**: the last three daily readings are at least 1.8× the earlier median and the latest 7-day total is up at least 25%, outside a seasonal window
- **Mixed**: a short spike happens inside a seasonal window
- **Steady**: readings exist, with neither a spike nor a seasonal window
- **Unavailable**: no complete Wikipedia or Mastodon series

A gradual holiday climb, like gingerbread views rising through December, is treated as seasonal rather than viral.

## Weather location

Weather uses Johnsonburg, Pennsylvania (`41.4856`, `-78.6775`, `America/New_York`) as a demonstration point for the Kay & Rose pilot area. It is not read from a signed-in bakery profile and does not change live Kay & Rose data.

Regional event listings were not added. No approved no-auth events feed was used.

## Local recommendations

Local margins, historical sales, and posting-window recommendations now live in the signed-in workspace. See `Documentation/bakery-local-recommendations.md`. `/api/trends` and `/studio.html#trends` still use public samples only.

## What this still does not do

- Paid search or social APIs
- Scraping behind logins
- Full coverage of customer search demand
- Regional event listings

## Tests

```bash
npm test
npm run typecheck
```

`tests/trends-intelligence.test.ts` covers the 12 topics, the seasonal calendar, spike versus seasonal labels, unavailable Reddit, and a mocked `/api/trends` payload. Live network calls are not required for those tests.
