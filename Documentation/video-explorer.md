# Bakery video explorer

Open /studio.html#videos or choose Trends → Videos in the public studio. The workspace link opens the demo. Saved sources use the studio watchlist in this browser. The private bakery account does not sync demo saves. Plan campaign starts an editable idea using the chosen topic or category. It never publishes, copies a creator's description or sets a customer order link.

## Library and kitchen tests

Open Baking library for 85 links across 40 topics. Each topic includes a DoughForge experiment. Compare two batches, record the variable, full cost and sellable yield, then save to Watchlist and reopen with Review test. Recent uploads checks nine public YouTube channel feeds and displays available channels only. This view is separate from API searches and does not rank popularity. A channel may contain non-bakery videos.

## Preview setup

1. Enable YouTube Data API v3 in Google Cloud. Restrict a server key to that API and set project quota limits before opening access. Keep it out of public variables and source control.
2. Set YOUTUBE_API_KEY for the launch branch in Vercel Preview and redeploy the preview. Leave it unset to use reference mode.
3. Open Videos and choose YouTube search. Select Cookies, Macarons, Canada, Last 7 days and Newest. Search and compare the links, dates and channel names with YouTube. Check a second country and a 24-hour window. Verify a change hides old results until submitted.
4. Save one source, reload, check Watchlist and start a draft. Test mobile layout, keyboard controls and the empty state. Leave production disabled until the preview passes.

## Coverage

Search returns up to 24 YouTube videos for one query. Countries represent playback availability. Windows apply to publication dates. Counts are cumulative and missing counts stay blank. Most viewed is YouTube search ordering. There is no local viewer estimate, growth score or cross-platform ranking. TikTok Creative Center opens separately.

The public route limits uncached searches to 12 per rolling hour per warm instance. Matching searches share results for 30 minutes in memory. The CDN may cache successful responses for another 15 minutes. These limits do not enforce a global quota. The checked time identifies the upstream snapshot. Service outages, missing credentials and limits show labeled examples. Thumbnails load from YouTube and source links open YouTube.

Run npm test, npm run typecheck and npm run build before promotion. Automated tests use simulated provider responses.
