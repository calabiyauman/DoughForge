# Bakery websites and ads analytics

Planning note for later launch milestones. This is not milestone 1 work.

## Goal

Let each bakery either keep an existing website or get a DoughForge-created site, then measure visits and conversions from DoughForge, Meta ads, and Google ads.

## Website paths (milestone 6)

- **Import:** the bakery supplies an existing public URL. DoughForge reads public pages for name, photos, hours, locations, and menu cues. Import does not change the bakery’s current host unless they ask.
- **Create:** if the bakery has no site, DoughForge publishes a branded page for specials, pickup details, and later checkout.
- Custom domains and seasonal checkout stay in the same milestone.
- Kay & Rose workflows are generalized only with permission.

## Tracking (milestone 7)

Track first-party events on DoughForge and on DoughForge-hosted bakery sites:

- Page view
- Sign-up
- Onboarding complete
- Campaign draft saved
- Order started
- Order completed

Optional Meta Pixel and Google Ads tags use those same events. Prefer server-side conversion events where the ad platforms support them. Each bakery’s pixel, ads account, and event stream stay tenant-isolated.

## Consent and isolation (milestone 8)

- Essential authentication cookies may run without marketing consent.
- Analytics and advertising cookies wait for consent.
- Tracking IDs from one bakery are never used for another bakery.
- Privacy, retention, export/deletion, and marketing consent are launch gates before a live campaign.

## Current status

Experimental request-shop pages now exist at `/shop` and `/shop/[slug]`, with bakery editing at `/workspace/shop`. Experimental branded sites now exist at `/site` and `/site/[slug]`, with import preview at `/workspace/site`. See `Documentation/bakery-branded-sites.md`. Multi-location daily capacity is in `Documentation/bakery-multi-location-capacity.md`.

Experimental first-party events now record page view, signup, onboarding complete, campaign draft saved, order started, and order completed in the local workspace store. Public intake is `POST /api/analytics/events`. Bakery members can read tenant-scoped counts at `/workspace` and `GET /api/workspace/analytics`. See `Documentation/bakery-first-party-analytics.md`.

Experimental ads tracking now lets a bakery store tenant-isolated Meta Pixel and Google Ads IDs. Live bakery shops and sites load those tags only after marketing consent. Local ad spend records feed the bakery report. See `Documentation/bakery-ads-tracking.md`.

Experimental local privacy work now adds a tenant-scoped owner/manager export, owner-only bakery deletion, 90-day analytics retention, and a marketing-consent control that defaults to denied. Essential auth cookies may run without marketing consent. First-party page views stay cookieless. DoughForge itself does not set advertising cookies. After marketing consent, a live bakery shop or site may load that bakery’s stored tags. See `Documentation/bakery-privacy-export-deletion.md` and `Documentation/bakery-ads-tracking.md`. Custom domains, payments, live campaigns, and production send/charge stay later work. Sender verification, recovery drills, and isolation review remain launch gates before a live campaign.
