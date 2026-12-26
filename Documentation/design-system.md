# DoughForge design system

Shared visual language taken from the landing page at `/`. Tokens, logo, navigation, buttons, cards, and forms live in `app/brand.css` and `components/brand/`.

## Tokens

- Cream background `#fbfaf6`
- Text `#202435`, muted `#515665`
- Brand blue `#354edb`, CTA `#344ddb`
- Georgia headlines, Arial body
- Pill buttons, 18px cards, soft shadow `0 8px 40px #00000014`

## Chrome

The loaf wordmark, product navigation, and muted footer appear on shop, sign-in, sign-up, workspace, and the cookie cutter header.

Product links: Home `/`, Studio `/studio.html`, Trends `/studio.html#trends`, Shop `/shop`, Workspace `/sign-in` or `/workspace`, Cookie cutter `/cutter`.

## Surfaces

- `/` keeps the original landing layout and adds the same product links.
- `/shop` and `/shop/[slug]` use DoughForge chrome around bakery catalog cards.
- `/sign-in`, `/sign-up`, and `/workspace` share the cream card system, including fail-closed unavailable screens.
- `/cutter` keeps the tool layout with the DoughForge header, colors, and background.
- `public/studio.html` keeps IndexedDB, Trends, Radar, Social discovery, and Watchlist behavior. Only chrome, type, colors, buttons, and product links were restyled.

## Out of scope

This note does not change shop request logic, workspace authorization, or trends data collection.
