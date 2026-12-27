# Bakery specialties

Implemented locally · December 26, 2026

In **Settings → Bakery specialties**, choose any combination of whole categories,
individual products and up to 20 custom product names (one per line, 80 characters
each). Categories and names are additive: to recommend macarons but not all cookies,
select Macarons without selecting Cookies. Save specialties separately from the
business listing. Imported profile text never changes these choices.

## Recommendation rules

- No choices means unrestricted. **Clear all** followed by **Save specialties**
  restores that default. **Show all** temporarily bypasses personalization;
  **Use specialties** restores it. Existing Radar search and category filters still apply.
- By default, matches come first, preserving the original order in each group.
  **Show only matching topics** narrows the list and the visible trend highlights.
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
- Studio: `public/studio.html` mounts `demo-bakery-specialties` beside business
  settings and applies preferences in `readings()` after search and sort.
  `public/trend-planner.js` applies them in `comparison()` and keeps original
  campaign row indices. The demo uses only the browser's
  `doughforge.studio-demo.specialties.v1` local storage key, never private settings.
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
writes using fixtures. Run alongside the trend-planner, workspace-trends and
trends-intelligence tests. Typecheck with `npm run typecheck -- --incremental false`.

Checked the Studio flow with isolated synthetic readings at 360px: saving,
returning to Settings, Radar filtering, Show all, a no-match holiday, the correct
campaign draft after filtering, and clearing preferences. No live account or
database was used. Before release, verify a signed-in save and reload against a
disposable non-production bakery.
