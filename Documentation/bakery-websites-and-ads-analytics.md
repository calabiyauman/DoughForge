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

Experimental request-shop pages now exist at `/shop` and `/shop/[slug]`, with bakery editing at `/workspace/shop`. Experimental branded sites now exist at `/site` and `/site/[slug]`, with import preview at `/workspace/site`. See `Documentation/bakery-branded-sites.md`. Custom domains, payments, and ads tracking stay later work.
