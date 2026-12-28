# Bakery trends intelligence

Experimental milestone 3 slice for Trends and events, in the workspace and the public demo. DoughForge now shows bakery-supply signals next to customer-demand signals. These readings are public samples, not local sales and not full internet coverage.

## Where it appears

- Popular now: `/workspace/trends#popular` when signed in, `/demo#popular` for visitors
- [Holiday and event planner](#holiday-and-event-planner): Events and holidays, at `/workspace/trends#planner` and `/demo#planner`
- API: `/api/trends`
- Bakery posting sample: `/api/bakery-discovery`

Until December 27, 2026 this was the Studio’s Trends page. Its Radar and Social discovery are now Popular now, and its Watchlist is Saved ideas. The page labels customer reading separately from bakery posting, and adds seasonal, weather, and popularity context. It names its sources (Wikipedia, Mastodon and Hacker News) and says Facebook, Instagram and TikTok aren't included. Links to those and other sites sit under “Look it up yourself”.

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
| Public Bluesky post search | A sample of recent English posts naming each topic, last 7 days | Public API, no key |
| Bakery occasion calendar | US bakery occasions and lead windows in `America/New_York` | Local calendar, always available |
| National Weather Service | Opt-in forecast for a rounded US ZIP center | Public, no key; not included in shared Radar |

Google Trends remains a manual outbound link. It has no official public API, and unofficial access was blocked during this work, so DoughForge does not scrape it or invent Trends numbers.

### Public conversation on Bluesky

Added December 27, 2026, replacing Reddit. DoughForge calls `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts` with its own User-Agent, no key, `sort=latest`, `lang=en` and `limit=100`.

- **What is kept:** posts whose own text names the product. Posts are dropped if they carry any label on the post or author (adult, spam, moderation, and `!no-unauthenticated`, the author's request not to be shown to logged-out readers), repeat the same author's text, contain obvious adult wording, or match a known other meaning (Brownies as Girl Guides, LEGO gingerbread, "cheesecake" as pin-up art, the Sourdough weather station). Queries and filters are in `lib/trends/topics.ts`.
- **What is shown:** posts kept, accounts, likes, replies, how far back the sample reaches, and up to three example links. When Bluesky has more matches than one page, the reading is marked `capped` and called a sample, not a total. Bluesky's rounded `hitsTotal` is not used. It is public conversation, not customers, local demand or sales.
- **Requests:** 12 per refresh, three at a time, 3 seconds each and 6.5 seconds overall. Readings are shared for up to four hours per warm server instance. A failed topic waits five minutes and does not stop the others. A 403 or 429 stops the run and pauses Bluesky for 15 minutes.
- **If Bluesky is unavailable:** the last good reading from the same server instance is shown for up to three days with its date, without post text or links, and does not count toward confidence. Otherwise the topic says it could not be read. A new server instance has no earlier reading to fall back on.
- **Post text:** treated as untrusted. Control characters are removed, excerpts are cut to 140 characters, the page escapes them, and links must match a bsky.app post address. Names and handles are not returned. The reading saved in the browser leaves examples out. The shared fetch helper in `lib/trends/http.ts` uses `no-store` for Bluesky, so raw replies are not written to the Next.js fetch cache. Other sources keep the four-hour cache.

Bluesky sometimes refuses this endpoint to reduce load. DoughForge accepts that refusal and does not alter queries to get around it.

**Why Reddit was removed:** Reddit blocks logged-out `.json` requests, so all 12 searches always failed with 403. Its policy requires explicit approval for access and written approval for commercial use. Reported changes also closed new public API requests on October 31, 2026, ended RSS support on November 13, 2026, and end remaining public API access in March 2027. DoughForge does not disguise itself or use a proxy. Older readings that still contain `customer.reddit` load safely, and the old Reddit source entry is hidden.

## Bakery-supply signals

| Source | What it measures |
| --- | --- |
| Mastodon hashtag history | Six complete days of public hashtag uses on mastodon.social |
| Mastodon tag timelines | `/api/bakery-discovery` still samples `#baking`, `#bread`, `#dessert`, `#cookies`, and `#cake` |

These feeds show what some bakeries and enthusiasts are posting. They are not a census of Instagram, Facebook, or TikTok.

## Provenance, sample size, and unavailable states

`/api/trends` still returns `rows[].views`, `rows[].social`, `viewsEnd`, and `socialEnd` as before. It also returns:

- `customer.wikipedia`, `customer.bluesky`, `customer.seasonal`
- `bakery.mastodon`
- `pattern` with `spike`, `seasonal`, `mixed`, `steady`, or `unavailable`
- `confidence` with level, reason, available sources, and attempted sources
- `sources[]` covering customer, bakery, and context feeds
- `demand.occasions`, `demand.weather`, and `demand.popularReading`

If a source fails, the row remains and that source is `unavailable` with a reason. Missing values are not replaced with estimates.

`confidence` in the API is high when complete Wikipedia and Mastodon series are both present, plus either an adequate Bluesky sample (at least 20 posts from 10 accounts, read in the current window) or an open seasonal window. A thin, older or missing Bluesky sample neither raises nor lowers the level. Reddit never succeeded, so out-of-season topics could not reach high before; they now can. This field is not shown in Studio. The confidence and direction shown there come from [momentum](cross-platform-trends.md), which does not use Bluesky.

## Spikes and seasonal patterns

The classifier is intentionally simple:

- **Seasonal**: the topic is inside a listed occasion window, such as gingerbread around Christmas
- **Spike**: the last three daily readings are at least 1.8× the earlier median and the latest 7-day total is up at least 25%, outside a seasonal window
- **Mixed**: a short spike happens inside a seasonal window
- **Steady**: readings exist, with neither a spike nor a seasonal window
- **Unavailable**: no complete Wikipedia or Mastodon series

A gradual holiday climb, like gingerbread views rising through December, is treated as seasonal rather than viral.

## Weather location

There is no default location. Shared Radar uses an Eastern reference day for US occasions and never fetches a profile or forecast. Local weather is separate. The public demo uses its own selected ZIP, never signed-in bakery data.

Weather remains independent of the Planner’s event-area selection.

## Holiday and event planner

Added December 26, 2026 on the launch branch. This public demo uses no account, order data, API key or paid service.

- Use **Week** (Monday–Sunday) or **Month** with date navigation and Today. The agenda includes planning windows, holidays, event dates and separate application or price milestones. Choose a holiday to jump to its date. Dates run from today through the end of the next calendar year in the selected location's timezone.
- **Holiday trends** compares seven complete UTC days ending two days ago against the preceding week. Each of the three most recent completed occurrences uses the seven days ending on the actual holiday versus its preceding seven days, including for Easter, Thanksgiving and other moving dates. A holiday that has not completed the reporting lag is skipped. No selected future date is treated as observed.
- Numbers are worldwide human visits to English Wikipedia, not local sales, searches, predictions or proof of a holiday effect. Pairings in `lib/trends/planner.ts` are editorial and extend the Radar topics only for this view. The largest positive percentage is highlighted; a zero baseline has no growth percentage. Each cell requires all 14 daily counts. Missing data stays unavailable and can be retried.
- **Plan a post** opens a campaign draft on the suggested lead date or today, whichever is later. **Save idea** adds it to Saved ideas with organizer details. Nothing registers, pays, posts or sends a message.

### Business locations and monthly scans

**Signed-in:** `/workspace/onboarding` → Locations and hours → state code, five-digit ZIP, usual miles (1–200), optional higher maximum (up to 200), and a separate permission checkbox per location. Saving an enabled profile opens `/workspace/trends` on the first enabled location. Switch locations there or open via the workspace navigation. No state is preselected. Old profiles default to discovery off. Disabling stops new profile-driven lookups; previously queued public area scans may continue for 90 days after last use. Public storefronts and bakery sites exclude these settings. Private backup/restore includes them.

`POST /api/workspace/trends` requires a configured workspace, same-origin JSON, authenticated member with bakery read access and completed onboarding. The only accepted selection is a location ID from that bakery. No private calendar is written to public feeds or shared caches. Responses are private/no-store. Uses `lib/trends/localPlan.ts` and `recommendEvents.ts` after resolving the signed-in location; falls back to profile timezone, then UTC. No street address, bakery name, membership, order data or exact travel limits go to providers. [Zippopotam.us](https://www.zippopotam.us/) receives a ZIP. [NWS](https://www.weather.gov/documentation/services-web-api) receives a rounded center (two decimals) for timezone and forecast. Public ZIP context is cached up to 30 minutes per warm instance. If weather fails, the event feed can still provide a timezone. If ZIP and state disagree, the planner warns and omits local results. A state Google Trends link opens on request only; Wikipedia readings remain worldwide.

**Demo:** `/demo#planner` → enter a ZIP code and distance, then **Find events**. They stay in the tab until it reloads, apart from the lookup itself. US holidays work without a ZIP.

- `POST /api/trends/events` accepts the demo's JSON ZIP, limits, consent and timezone. Both planners use [Suumer](https://suumer.com/api) with ZIP, dates, category and fixed search bands. [Data terms](https://suumer.com/data-terms) require attribution and listing links alongside originals. Scans cover 366 dates: six 61-day windows each for markets and festivals, first 50 scheduled results per window/category. Search 50 miles and, if needed, 200 miles too, preserving inner results. Deduplicate and filter titles. High volume and failed pages are flagged. Listings may repeat or be missing; empty results do not mean there are no events.
- Suumer supplies event distances. Curated leads use great-circle distances between approximate ZIP centers via Zippopotam.us / [GeoNames](https://www.geonames.org/). Neither is a driving distance. The venue's posted date is used. Exact user limits apply after fetching. No longer trips without a higher maximum.
- Rank open food applications first, then unverified leads. Prefer organizer counts over estimates, bakery fit or event scale, then upcoming cutoffs and distance. Separate closed/pending nearby. Longer trips require specific organizer evidence or a sourced food-themed series with three or more listed dates at one venue. Repeats indicate scheduling potential, not popularity. Unknown attendance, eligibility, fees and availability stay unknown. No prediction of profit.
- Failed or partial scans retain prior complete listings. Opening checks for overdue areas even without cron. Partial snapshots retry next day. Public fetches coalesce by ZIP and band and use a warm-instance budget of eight normal or four wide searches per minute, not a global limiter.
- Background operation requires the existing workspace MongoDB configuration and a server-only `CRON_SECRET` (at least 16 random characters). `vercel.json` schedules `GET /api/cron/event-scans` daily at 12:00 UTC to **process only due monthly ZIPs**, not rescan everything daily. Vercel cron runs in production only after manual deployment. The handler fails closed without a matching bearer header. Do not use a production database for verification.
- `public_event_areas` stores public listings and scan metadata keyed by ZIP and standard/wide band, never owner or customer records. Saving a profile queues all opted-in ZIPs when scheduling is configured. It purges areas unused for over 90 days. Each successful scan becomes due the first day of the next month. Each daily tick atomically claims up to three areas, retrying failed work the next day. At most 84–93 areas/month can refresh unattended without retries; busy queues may lag. Opening Planner fetches overdue areas on demand. Without the database and secret, the server uses a bounded warm cache only, and Planner still checks on opening.
- Automated checks in `tests/local-events.test.ts` simulate the upstream feed and the scheduler queue, including failed pages, rejected locations, deduplication, month rollover, incomplete coverage and missing authorization. Browser checks used isolated demo ZIPs 15845 and 97204 without a live database.

### Vendor guide

The 2027 guide is an editorial snapshot for selected PA and MN events, not a nationwide verified directory. Both planners show only listings within the selected travel limits. Nationwide public discovery is separate from manual verification.

Review the organizer links in `lib/trends/vendorGuide.ts` before updating the checked date. Verify dates, remaining food space, baked-good eligibility, insurance, processing costs and whether a deadline is a price change or a hard close. Do not substitute craft or admission prices for food fees. The UI removes past events, stops recommending applications after 30 days or a passed application deadline, and never projects events into the next year.

Evidence checked December 26, 2026:

- [Minnesota State Fair, Aug 26–Sep 6](https://www.mnstatefair.org/get-involved/concessions-and-exhibits/): year-round application free; food concession fee 15% of gross after applicable taxes, other expenses separate. [Attendance](https://www.mnstatefair.org/about/attendance/) was 1,923,325 over 12 days in 2026, not a 2027 forecast. [Angelic Arts](https://angelicartsfestival.com/vendor-information/) estimates 2,831 visitors in 2026, before its venue move. [Westmoreland sponsor kit](https://artsandheritage.com/wp-content/uploads/2026/10/2027-Festival-Sponsorship-Kit-with-Form.pdf) estimates up to 100,000 over four days. [Elk Expo](https://elkexpo.com/) promotes 100+ vendors; not an attendance figure.
- [Pittsburgh Coffee & Chocolate, Mar 13](https://www.eventeny.com/events/pittsburghcoffeechocolatespringfestival-35774/): $150 food booth through Jan 5, then $200; applications close Feb 27. Bakery and cottage vendors welcome; samples required.
- [Elk Expo, Jun 25–26](https://elkexpo.com/new-vendors/): applications open for spring review. The $200–$300 nonmember pages carry a 2022 header, not a confirmed 2027 price. Do not pay before approval.
- [Clearfield, Jan 30](https://starrhillwinery.com/groundhog-wine-and-shine) and [Erie, Mar 19–21](https://eriepromotions.com/erie-home-and-garden/erie-home-exhibit-request/) require direct bakery eligibility confirmation.
- [Ridgway, Apr 21–24](https://chainsawrendezvous.org/2027/vendor-info/): the [registration form](https://register.chainsawrendezvous.org/vendors/) sets the Food option to $250 per 10 × 10 space, distinct from Retail. Processing may be additional. [WoodFest, Mar 19–21](https://woodfestpa.com/vendor-application/) lists $200 for a food truck or trailer only.
- Farther afield, [Angelic Arts](https://angelicartsfestival.com/vendor-information/) welcomes baked goods, with $50/day or $90/weekend through Jan 31. [Westmoreland](https://artsandheritage.com/food/) has a Jan 31 postmark deadline for its July event and a $500 prepackaged rate in its food contract.
- The guide separates unconfirmed bakery eligibility in Punxsutawney, pending details for Elk County Blizzard Fest and Kane’s Art in the Wilds, and the [sold-out Forest County festival](https://www.forestcountybigfootfestival.com/faqs). No forms were submitted.

### API and verification

`GET /api/trends/planner` returns the calendar and guide without calling Wikimedia. `?holiday=easter` (or another listed ID) requests only that comparison. Up to five topics and four windows are queried, at most five requests at once, with an eight-second fetch budget. Matching requests share a warm-instance promise and completed reports for up to four hours, keyed by UTC day and holiday. Successful reports allow five minutes of browser caching and one hour of CDN caching. Partial responses use `no-store` and can be retried; the calendar remains available.

`tests/trend-planner.test.ts` and `tests/workspace-trends.test.ts` use simulated upstream responses and in-memory tenants. Browser checks: switch month/week across New Year, switch MN/PA/disabled OR locations, verify changed timezone, state link, cutoff and evidence, submit a synthetic travel-limit edit and remove the demo stretch cap. Check desktop and 375px layouts. No live workspace or production scheduler used.

## Local recommendations

Local margins, historical sales, and posting-window recommendations now live in the signed-in workspace. See `Documentation/bakery-local-recommendations.md`. `/api/trends` and Popular now still use public samples only.

## What this still does not do

- Paid search or social APIs
- Scraping behind logins
- Full coverage of customer search demand
- Comprehensive vendor inventory, automated fee verification, automatic registration or deadline notifications

## Tests

```bash
npm test
npm run typecheck
```

`tests/trends-intelligence.test.ts` covers the 12 topics, the seasonal calendar, spike versus seasonal labels, a mocked `/api/trends` payload, and Bluesky success, capped samples, partial failure, 403/429, malformed replies, hostile text and readings saved in the old Reddit shape. Live network calls are not required for those tests.
