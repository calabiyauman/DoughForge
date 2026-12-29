# Google Places

DoughForge uses Google Places API (New) for two things:

- **Address suggestions.** While an owner types a street address, Google Maps suggests matches. Picking one fills in the address. During setup it also fills in the city, state and ZIP.
- **Linked Google Maps listing.** An owner finds their bakery and links it. The listing card shows the name, rating, address, phone, website and hours that customers see on Google Maps.

## Where it appears

- **Set up your bakery** (`/workspace/onboarding`, new bakeries only): a listing card on the start screen, beside the website import, and an optional street address on the location step.
- **Business details** (`/workspace/settings`): a listing card above the form, and suggestions on the public business address.

Both are hidden until `GOOGLE_API_KEY` is set.

## What is stored

Google's [Places policy](https://developers.google.com/maps/documentation/places/web-service/policies) forbids copying and saving business names, addresses or reviews from Places. So:

- A linked listing is stored only as its place ID, in `googlePlaceId` on the bakery. Everything else is loaded from Google each time the card opens. Nothing is cached.
- The listing never fills in DoughForge's own business details.
- Only a street address the owner picks from the suggestions is kept. The address lookup accepts street addresses only and refuses business listings.
- The place ID is left out of ordinary bakery reads, included in the backup file, and deleted with the bakery.

Importing details from Google still needs Google Business Profile access. See [Bakery connections](bakery-connections.md).

## Setup

1. In a Google Cloud project with billing on, enable **Places API (New)**.
2. Create an API key and restrict it to **Places API (New)**.
3. Set daily quotas for Autocomplete, Text Search and Place Details, and a budget alert.
4. Set `GOOGLE_API_KEY` on the server and redeploy. The key never reaches the browser.

`google-places` in `DOUGHFORGE_KILL_SWITCH` turns both features off.

## Cost

Each request asks only for the fields shown.

| Use | Google request | Billing tier |
| --- | --- | --- |
| Typing an address | Autocomplete (New) | Autocomplete session |
| Picking an address | Place Details (New) | Essentials |
| Searching for a bakery | Text Search (New) | Pro |
| Viewing a listing | Place Details (New) | Enterprise |

Viewing a linked listing is a paid lookup each time Business details is opened. DoughForge limits use per person, per bakery and across the site (`PLACES_LIMITS` in `lib/google-places/store.ts`).

## Attribution and legal pages

Suggestions, search results and listings sit in their own bordered box with the Google Maps logo (`public/google-places/google-maps.svg`) and any data providers Google names. The terms and privacy pages include Google Maps' terms and privacy policy.

## Code

- `lib/google-places/client.ts`: requests to Google.
- `lib/google-places/service.ts`: access checks and actions.
- `lib/google-places/store.ts`: the stored place ID and usage limits.
- `app/api/workspace/places/route.ts`: `POST /api/workspace/places`.
- `public/google-places/address.js`: the suggestion list.
- `components/google-places/`: the address field and listing card.

## Tests

`tests/stores/google-places.test.ts` covers suggestions, refusing business addresses, storing only the place ID, access and limits.
