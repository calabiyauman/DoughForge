# DoughForge design system

Shared visual language taken from the landing page at `/`. Tokens, logo, navigation, buttons, cards, and forms live in `app/brand.css` and `components/brand/`.

## Tokens

- Cream background `#fbfaf6`
- Text `#202435`, muted `#515665`
- Brand blue `#354edb`, CTA `#344ddb`
- Georgia headlines, Arial body
- Pill buttons, 18px cards, soft shadow `0 8px 40px #00000014`

## Chrome

The loaf wordmark, product navigation, and muted footer appear on shop, sign-in, sign-up, workspace, and the cookie cutter header. As of December 28, 2026 the shared mark is the cream and coral sourdough image in `public/brand/doughforge-mark.png`.

Product links: Home `/`, Demo `/demo`, Trends `/demo#popular`, Shop `/shop`, Workspace `/sign-in` or `/workspace`, Cookie cutter `/cutter`.

Since December 30, 2026, marketing pages can pass `earlyAccessHref` to `AppChrome` or `SiteNav`. It adds a filled **Get early access** link (`.df-nav-join`) ahead of the other menu links and a plain one in the footer.

## Surfaces

- `/` keeps the original landing layout and adds the same product links.
- `/shop` and `/shop/[slug]` use DoughForge chrome around bakery catalog cards.
- `/sign-in`, `/sign-up`, and `/workspace` share the cream card system, including fail-closed unavailable screens.
- `/cutter` keeps the tool layout with the DoughForge header, colors, and background.
- `/demo` uses the workspace shell. `public/studio.html` only forwards old links.

## Out of scope

This note does not change shop request logic, workspace authorization, or trends data collection.
