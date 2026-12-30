# Business settings and profile import

Added December 26, 2026. One-click import added December 27, 2026. This is the bakery's own listing, not a customer database.

**Status:** website and Square import are built and tested against invented sites and an invented Square. Neither has run against a real bakery's website, a real Square account or MongoDB. Facebook and Instagram import is built the same way and still needs Meta's approval for other businesses. Google waits for platform approval.

## Where to edit

- The browser-only copy in the Studio closed on December 27, 2026. The demo has no settings editor.
- **Workspace → Business settings** (`/workspace/settings`): owners and managers share the bakery's private listing. The first draft starts with its name, hours (such as `Mon–Sat 7 am–3 pm`) and order notice.

Editing or importing a listing never changes operating hours, capacity, prices, published pages, travel preferences, onboarding or AI notes. The saved business email is the reply address on [customer order emails](customer-order-emails.md).

## Saving (December 29, 2026)

- `components/workspace/settingsSave.ts` links the details form and the specialties form, so either save button saves both.
- Confirming an import also saves details typed into the form beforehand.
- Leaving the page with unsaved changes asks first. The setup guide saves them before moving on.
- The browser checks that the saved reply holds every value sent. The store accepts the local write-concern quirk.
- Pasted listings now find unlabeled US street addresses and join days and times on separate lines. Phone numbers accept en and em dashes.

## Import flow

1. Press one button for a source.
2. Check the details on one screen.
3. Press **Confirm import**. That saves. Nothing is saved before it.

On the review screen:

- New details are ticked. Every value can be edited and shows where it came from.
- Where the bakery already has something different, both are shown and the current one is kept unless the new one is chosen.
- Hours that can't be read with confidence are shown as found, with a warning, and aren't ticked. Editing them is how they get imported.
- The address carries a reminder that a home bakery may not want it public.
- Unsaved edits in the form behind it are neither saved nor lost.
- If someone else saved in the meantime, the save is refused with a 409 and the review stays open.

## Sources

| Source | What it brings in | Status |
| --- | --- | --- |
| Bakery website | Name, description, phone, email, address, hours, order link, social links | Workspace only, owners and managers |
| Square | Name, phone, email, website, address, hours, description, social links. Asks which location if there are several | Needs a [connected account](bakery-connections.md) |
| Google Business Profile | | “Coming after approval”, no button. `googleListing` is written and tested |
| Facebook and Instagram | Page or profile details from a connected account | Each has its own card once [set up](facebook-instagram-connections.md). Otherwise “Coming after approval”, no button |
| Other ways to import | Pasted text, or one file up to 128 KB | Works everywhere, read in the browser |

Google's Places and Maps services aren't used, because their policy forbids saving names, addresses, phones and hours. No social platform is read automatically. An address on one is saved as a link only.

Pasting understands Facebook Page text or JSON, Google location JSON, Instagram and TikTok profile downloads, copied page metadata, contact cards, and lines such as `Hours: Tue–Sat 8–4`. Everything is read by fixed rules, not AI.

## How a website is read

It reads the home page and up to four pages on the same site that look like contact, about, hours or location, one at a time. Pages are parsed as plain text, nothing on them runs, and they aren't stored.

- **Addresses:** HTTPS on the normal port only; `http` is upgraded. No sign-in details, IP addresses or local names.
- **Private networks:** every address the name resolves to must be public, in IPv4 and IPv6. The connection goes to the address that was checked, so a second lookup can't change it. Each redirect, four at most, is checked again from the start.
- **Limits:** 6 seconds a request, 25 seconds in all, 2 MB a page after unpacking, web pages only.
- **Manners:** identifies itself as DoughForge, sends no cookies or visitor headers, and obeys `robots.txt`. It doesn't follow `Crawl-delay`.
- **Errors:** private, missing, slow and broken sites all give the same message.
- **Own site:** the button says that importing confirms it's the bakery's own website. The server refuses a request without that.
- **Tries:** 6 in 10 minutes and 30 a day per person, 40 a day per bakery. Square imports count too. Mistyped addresses don't. Counts are in MongoDB, so they hold across servers.

`DOUGHFORGE_KILL_SWITCH=website-import` turns website import off. There are no new environment variables.

**Not read:** hours or addresses marked up only as microdata (`itemprop`), pages that need JavaScript to show their text, and PDFs or images. Holiday hours are skipped.

The Bakery site import uses this reader too, for one page at a time. See [branded sites](bakery-branded-sites.md#how-the-page-is-read).

**Other addresses users can supply** (checked December 27, 2026): these two imports are the only places where the server opens one. Product photo links are loaded by the visitor's browser. Recipe Lab accepts an uploaded JPEG, not a link. Trend, event, weather and video lookups go to fixed services, with only a ZIP code or search choice added.

## For the later Google and Meta sign-in

`instagram_business_account` is an official Facebook Page field. By default it returns only an ID, so the request must ask for `instagram_business_account{id,username}`. `username` is listed as a public field of an Instagram user. Without it, no Instagram link is imported.

## Data boundaries

`/api/workspace/settings` uses the workspace session and current membership. The submitted bakery ID is a consistency check, not a way to pick a tenant. Only reviewed values and source labels are saved, never an upload, page or preview. Links are normalized to HTTPS and lose fragments and most query text, so check links that depend on it.

`POST /api/workspace/settings/import` only finds values. Saving is the separate `PUT /api/workspace/settings`, with its revision check.

Listings live in `bakeries.businessSettings`. General bakery reads leave the field out. The privacy download includes it, deleting the bakery removes it, and an operational restore leaves it alone. `profileImportLimits` holds the counts. Per-person counts are hashed and hold no bakery ID.

## Code and tests

- `public/business-settings/`: the editor, import panel, review screen and shared readers, used by the demo and the workspace.
- `lib/business-settings/`: `publicUrl.ts` (address rules), `publicFetch.ts` (safe requests), `sitePage.ts` (one page, for the Bakery site import), `server.ts` (limits and network for the routes), `robots.ts`, `html.ts`, `website.ts`, `providerListings.ts` (Square, Google, Facebook), `importLimits.ts`, `importProfile.ts` (rules).
- `tests/business-settings.test.ts`, `tests/business-import-website.test.ts` and `tests/stores/business-import.test.ts`. The website tests run the real request code against a server on the same computer, through a replaceable lookup and connection that only tests supply.
- Browser checks on December 27, 2026, desktop and phone, with made-up data: website review and save, Square location choice, Square not connected, an out-of-date save, the former Studio sample, and pasting. One live read of `https://example.com` worked.

## Google Maps

With `GOOGLE_API_KEY` set, Business details also shows a linked Google Maps listing and suggests street addresses. If Google denies that key, the page says Google Maps isn’t available. See [Google Places](google-places.md).
