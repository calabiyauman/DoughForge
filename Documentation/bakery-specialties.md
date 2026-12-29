# Bakery specialties

Implemented locally · December 26, 2026. Split into specialties and topics December 29, 2026.

**Settings → Specialties and topics** has two separate parts:

- **What is your bakery known for?** Up to 30 specialties, chosen from presets or typed.
  Stored as `specialties`. The assistant and the idea cards use them. Saves from before
  this split have no `specialties`, so `knownFor()` reads their topic choices instead.
- **Which topics do you want to follow?** Whole categories, individual products and up to
  20 custom names (one per line, 80 characters each). Stored as `categories`, `items` and
  `focusOnly`. **Use my specialties** copies specialties into topics. Categories and names
  are additive: to follow macarons but not all cookies, select Macarons without Cookies.

Either save button on the page also saves unsaved changes in the other form. Imported
profile text never changes these choices. Specialties picked during onboarding are saved
here with no topics.

## Recommendation rules

- No topics means unrestricted. **Clear all** followed by **Save specialties and topics**
  restores that default. **Show all** temporarily bypasses personalization;
  **Use my topics** restores it. Existing Radar search and category filters still apply.
- By default, matches come first, preserving the original order in each group.
  **Show only matching topics** narrows the list and the visible trend highlights.
  The form explains this beside the checkbox.
  With no match, the view explains the coverage gap and offers Show all.
- Matching uses explicit topic categories and a preset lookup for holiday rows that
  lack category data. Names are case/spacing normalized. Known English product
  singulars/plurals are recognized; other custom names match the full name only.
  A choice does not create a new reading, change measurements or imply local demand.
- Holidays, organizer listings, event ranking, locations, weather, travel limits,
  saved ideas and campaign drafts are not filtered. Missing organizer fit is unknown.

## Integration and privacy

- Shared matching and form: `public/bakery-specialties/`. Keep the preset mapping
  aligned with `lib/trends/topics.ts` and the holiday extras in `lib/trends/planner.ts`.
- The demo doesn't include specialties. The browser-only copy closed with the Studio
  on December 27, 2026.
- Private workspace: `app/workspace/settings/page.tsx` mounts `BakerySpecialties`;
  `app/workspace/trends/page.tsx` uses `useSpecialtyTopics` for holiday readings.
  Specialty values are never sent to public trend endpoints. If settings fail to
  load, the holiday view explicitly falls back to all topics.
- `GET` and `PUT /api/workspace/settings/specialties` use the authenticated
  workspace membership and a completed bakery. Members with `read-bakery` can
  use the shared choices. Only `update-bakery` roles (owner/manager) may save.
  PUT requires same origin, the reviewed bakery ID and its current revision.
  A stale revision returns 409; reload before retrying.
- `lib/bakery-specialties/service.ts` updates only the tenant document's
  `bakerySpecialties` field. No new collection, migration or profile overwrite.
  `lib/workspace/mongoStore.ts` omits it from general bakery snapshots.
  Tenant deletion removes it. The current profile export/restore does not transfer
  these private preferences.

## Verification

`tests/bakery-specialties.test.ts` covers sorting, filtering, name validation,
topic coverage, unavailable readings, authorization, tenant isolation and stale
writes using fixtures. Run alongside the trend planner, workspace-trends and
trends-intelligence tests. Typecheck with `npm run typecheck -- --incremental false`.

Before it closed, the Studio flow was checked with isolated synthetic readings at 360px: saving,
returning to Settings, Radar filtering, Show all, a no-match holiday, the correct
campaign draft after filtering, and clearing preferences. No live account or
database was used. Before release, verify a signed-in save and reload against a
disposable non-production bakery.
