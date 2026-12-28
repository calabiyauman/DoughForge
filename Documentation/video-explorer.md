# Bakery video explorer

Signed in: Marketing → Trends and events → Videos (`/workspace/trends#videos`). Without an account: `/demo#videos`. Save idea keeps a video under Saved ideas, in the bakery account when signed in and only until reload in the demo. Plan a post starts an editable idea using the chosen topic or category. It never publishes, copies a creator's description or sets a customer order link.

## Library and kitchen tests

Open Tutorials for 85 links across 40 topics. Each topic includes a DoughForge experiment. Compare two batches, record the variable, full cost and sellable yield, then save it to Saved ideas and open it again from there. New uploads checks nine public YouTube channel feeds and displays available channels only. This view is separate from API searches and does not rank popularity. A channel may contain non-bakery videos.

## Preview setup

1. Enable YouTube Data API v3 in Google Cloud. Restrict a server key to that API and set project quota limits before opening access. Keep it out of public variables and source control.
2. Set YOUTUBE_API_KEY for the launch branch in Vercel Preview and redeploy the preview. Leave it unset to use reference mode.
3. Open Videos and choose Search YouTube. Select Cookies, Macarons, Canada, Last 7 days and Newest. Search and compare the links, dates and channel names with YouTube. Check a second country and a 24-hour window. Verify a change hides old results until submitted.
4. Signed in, save one video, reload, check Saved ideas and start a draft. Test mobile layout, keyboard controls and the empty state. Leave production disabled until the preview passes.

## Coverage

Search shows up to 24 YouTube videos for one query. The country is where a video can be watched, not where it is popular. Windows apply to publication dates. Counts are worldwide and cumulative, and missing counts stay blank. There is no local viewer estimate, growth score or cross-platform ranking. TikTok Creative Center opens separately.

**Order.** Most relevant is the default and keeps YouTube's order. Most viewed sorts by the counts shown, with unknown counts last. Newest sorts by publication date. Both sort only the videos YouTube returned for that search, not all of YouTube.

## Which videos are shown

One search asks YouTube for 50 candidates in Howto & Style (category 26), in English, with `recipe|tutorial` added and prank and mukbang excluded. One `videos.list` call then reads their title, description, tags, category and length. `judgeVideo` in `lib/trends/videoRelevance.ts` adds and subtracts the points in its `RULES` table and keeps a video at 4 points or more. A video must also name baking or a bake. The page says how many were left out, and never adds others to fill the gap. Scores aren't shown or saved.

`tests/helpers/labelledVideos.ts` holds 90 made-up videos marked by hand. The filter agrees with all 60 in the first set and 28 of the 30 in the later set. On its first run, before the rules were changed to suit it, the later set scored 22 of 30, which is the fairer guide to real results. It has not been checked against live YouTube results. Expect titles that aren't in English to be dropped.

**Quota** (Google's docs, checked December 27, 2026): `search.list` has its own limit of 100 calls a day, and each extra page of results is another call. We make one per uncached search. YouTube's developer policies also say not to modify search results or create derived data, so have someone check the filter against them before launch.

The public route limits uncached searches to 12 per rolling hour per warm instance. Matching searches share results for 30 minutes in memory. The CDN may cache successful responses for another 15 minutes. These limits do not enforce a global quota. The checked time identifies the upstream snapshot. Service outages, missing credentials and limits show labeled examples. Thumbnails load from YouTube and source links open YouTube.

Run npm test, npm run typecheck and npm run build before promotion. Automated tests use simulated provider responses.
