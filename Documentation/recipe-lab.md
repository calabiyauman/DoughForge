# Recipe Lab pilot

Open /recipe-lab from a Videos card or Kitchen. Anyone can calculate a test batch. Only an authenticated owner or manager can use inventory, generate a formula or confirm a kitchen recipe. The public demo at `/demo#recipe-lab` drafts and revises a recipe with OpenAI from what the visitor types. If that is unavailable, it fills in a sample draft from Sample Street Bakery’s ingredients. The linked video stays on YouTube. Generation sends typed observations and an optional user-selected still to OpenAI after a click. Use only material you may share. Never submit customer data.

The existing server OPENAI_API_KEY enables generation. OPENAI_RECIPE_MODEL defaults to gpt-5.4-mini independently of shape generation. No YouTube key is needed for manual recipes. The draft endpoint uses MongoDB hourly counters for up to eight attempts per bakery and 60 across the database. These count attempts including failed requests. Configure spend controls independently. Monitor and periodically purge old recipeLabLimits counters.

## Quick start

Try the cookie example without signing in. For local costing paste one ingredient per line, such as "250 g flour" or "2 each eggs". Include "Makes 12" or fill in the yield afterward. Enter a quote like "$12 for 5 lb" when asked. Exact inventory matches use compatible units. Check prior purchase units before accepting prices.

With AI enabled, start from text or an authorized photo. Revise a draft with a request like "Make 24 instead". The current method, quantities, ingredient names, yield and requested change go to OpenAI. Supplier and inventory records stay in DoughForge. The most recent AI revision can be undone in this tab. Review changes before saving.

## Starting from a video

DoughForge doesn't watch, download or transcribe the video, and the page says so. The baker watches it and fills in ingredients and amounts, steps and times, oven temperature and how many it makes. **Work out the cost** uses those notes as typed. With AI enabled, a draft can also be made from the notes and an optional picture. Prices are typed in or come from saved ingredients.

Permitted ways to go further, none built (checked December 27, 2026):

- **Captions.** YouTube's `captions.download` needs permission to edit that video's captions, so it works only for the baker's own videos.
- **Gemini.** Google's API accepts links to public YouTube videos. The feature is in preview, and its price and limits may change. Its output would still need testing in the kitchen.
- **Description.** The YouTube API returns the public description, which sometimes includes the recipe. The creator still owns the text.
- **Asking the creator** for the recipe and permission to use it.

## Pilot checks

- Compare 1,200 g flour from a $11 bag weighing 10 kg with a second quote. Expect $1.32 used. With 200 g on hand expect one full bag to buy.
- Check the prior purchase date and original unit before using it. Purchase events lack unit snapshots. A manually entered supplier quote can include delivery. The worksheet does not query stores or contact suppliers.
- Verify that changing mass to volume without measuring blocks totals. No density is inferred. Enter full labor, packaging and waste. Prices and “Left after batch costs” are estimates assuming all units sell. Batch costs are whatever was entered: ingredients, labor, packaging and other costs. Products and Reports use a different number, “left after product cost”, which is the price minus the one cost saved on the product.
- With a private sample bakery, verify a draft using authorized input. Review the estimated method, test the recipe, match every ingredient and confirm the product. Whole inventory units are required. Use smaller inventory units for fractional measures.
- Confirm that saving replaces only the selected kitchen recipe after confirmation. The source, method inputs, frame, costs and supplier worksheet are transient. Only yield, ingredient quantities and the reviewed method go to the recipes endpoint. Print before leaving to retain the cost comparison.
- Check manual mode without credentials and verify that an employee cannot generate or save. Do not promote until an authorized live generation and private kitchen round trip have passed.
