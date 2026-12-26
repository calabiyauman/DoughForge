# Recipe Lab pilot

Open /recipe-lab from a Videos card or Kitchen. Anyone can calculate a test batch. Only an authenticated owner or manager can use inventory, generate a formula or confirm a kitchen recipe. The linked video stays on YouTube. Generation sends typed observations and an optional user-selected still to OpenAI after a click. Use only material you may share. Never submit customer data.

The existing server OPENAI_API_KEY enables generation. OPENAI_RECIPE_MODEL defaults to gpt-5.4-mini independently of shape generation. No YouTube key is needed for manual recipes. The draft endpoint uses MongoDB hourly counters for up to eight attempts per bakery and 60 across the database. These count attempts including failed requests. Configure spend controls independently. Monitor and periodically purge old recipeLabLimits counters.

## Quick start

Try the cookie example without signing in. For local costing paste one ingredient per line, such as "250 g flour" or "2 each eggs". Include "Makes 12" or fill in the yield afterward. Enter a quote like "$12 for 5 lb" when asked. Exact inventory matches use compatible units. Check prior purchase units before accepting prices.

With AI enabled, start from text or an authorized photo. Revise a draft with a request like "Make 24 instead". The current method, quantities, ingredient names, yield and requested change go to OpenAI. Supplier and inventory records stay in DoughForge. The most recent AI revision can be undone in this tab. Review changes before saving.

## Pilot checks

- Compare 1,200 g flour from a $11 bag weighing 10 kg with a second quote. Expect $1.32 used. With 200 g on hand expect one full bag to buy.
- Check the prior purchase date and original unit before using it. Purchase events lack unit snapshots. A manually entered supplier quote can include delivery. The worksheet does not query stores or contact suppliers.
- Verify that changing mass to volume without measuring blocks totals. No density is inferred. Enter full labor, packaging and waste. Prices and contribution are estimates assuming all units sell.
- With a private sample bakery, verify a draft using authorized input. Review the estimated method, test the recipe, match every ingredient and confirm the product. Whole inventory units are required. Use smaller inventory units for fractional measures.
- Confirm that saving replaces only the selected kitchen recipe after confirmation. The source, method inputs, frame, costs and supplier worksheet are transient. Only yield, ingredient quantities and the reviewed method go to the recipes endpoint. Print before leaving to retain the cost comparison.
- Check manual mode without credentials and verify that an employee cannot generate or save. Do not promote until an authorized live generation and private kitchen round trip have passed.
