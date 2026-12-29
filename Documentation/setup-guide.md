# Sign-up, onboarding and setup guide

Added December 29, 2026.

## Sign-up

- The name field is labeled **Your name** and says the bakery name comes next.
- Opening an invite link calls `POST /api/invite` with the invite token. It fills in the name and email from the early access request or invited person, without using up the link.
- **Show** reveals the password while typing.
- Onboarding fills in the bakery name from the same request.

## Onboarding

- Right after creating an account, a new bakery sees **Start with what you already have** before the setup forms.
- **Import from your website** reads the bakery's own website through `POST /api/workspace/onboarding/import` and fills in the name, location, hours, about text and contact details. Pasting Google or Facebook details is offered underneath and is read in the browser (`lib/workspace/onboardingImport.ts`). Direct Google and Facebook connections still wait for platform approval.
- **I'll fill it in myself** skips this screen. **Import again** on the first step returns to it.
- Found details are reviewed with checkboxes before they fill the form. Contact details and links are saved to Business details when the bakery is created.
- **Copy hours** copies one day's hours to other days.
- **Goals and voice** has goal starting points with a summary, notice presets, tone cards, specialties and an example voice writer (`lib/workspace/onboardingVoice.ts`).

## Setup guide

- A new bakery starts the guide and goes to Business details after onboarding. Existing bakeries can open it from Business details.
- Steps: bakery profile, business and contact details, specialties and topics, connections, products, sales history.
- Each step shows a progress bar with **Done, next step** and **Skip for now**. The **Setup** button opens a side checklist.
- Steps are marked done automatically when the data exists. Progress is stored in `setupGuide` on the bakery document.
- While the guide is active, Home redirects to the next step and the Ask DoughForge button is hidden. **Finish later and open the assistant** ends it.
- Code: `lib/workspace/setupGuide.ts`, `lib/workspace/setupStore.ts`, `lib/workspace/beginSetup.ts`, `app/api/workspace/setup/route.ts`, `components/workspace/setup/`.

## Starting without data

- `components/workspace/ideas/TrendIdeas.tsx` shows public trend ideas from `GET /api/workspace/trend-ideas` on empty pages: Home, Products, Recipes, What to make, Campaigns, Photos and Reports.
- Idea buttons can open the assistant with a question (`components/workspace/assistant/askBridge.ts`).
- Campaigns can be drafted from any topic without a product (`topicDraft`).
- A recipe can create its product and new ingredients in the same form.
- Ingredients can start with a set of common baking ingredients.

## Tests

`tests/stores/setup-and-ideas.test.ts`.

## Google Maps

When Google Places is on, the start screen also lets new bakeries link a Google Maps listing, and the location step suggests street addresses. The listing doesn't fill in the forms. See [Google Places](google-places.md).
