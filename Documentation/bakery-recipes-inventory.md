# Recipes, ingredient purchases, inventory, and waste

Experimental bakery kitchen records. DoughForge does not buy ingredients, charge cards, or subtract stock when a request is confirmed.

## Ingredients and stock

- Quantities are whole numbers in `g`, `kg`, `oz`, `lb`, `ml`, `l`, `each`, `cup`, `tbsp`, or `tsp`
- Owners and managers can add or edit ingredients at `/workspace/kitchen`
- Employees can read inventory and record waste. They cannot record purchases or edit ingredients, stock amounts, costs or recipes
- Editing the amount on hand adds a stock record with the difference, the before and after amounts, and a reason (“Count correction” unless another is given)
- Saving an edit without touching the amount keeps the current stock, even if it changed while the form was open. If the amount was edited and stock has changed since, the edit is refused
- Changing only the unit, or adding a new ingredient with opening stock, does not add a stock record
- Ingredient names stay unique inside one bakery
- Another bakery cannot read or write these records

## Recipes

- Each catalog item can have one recipe
- A recipe stores yield quantity and one or more ingredient lines
- Duplicate ingredient lines on save are merged
- Production lists scale needed quantity with `ceil(recipe quantity * order quantity / yield)`
- Items on the production list without a recipe are named in `missingRecipes`
- Shortfall is the amount still needed after current on-hand stock

## Purchases and waste

- `POST /api/workspace/inventory/purchase` adds quantity to on-hand stock and can record a local cost
- `POST /api/workspace/inventory/waste` subtracts quantity and rejects amounts larger than stock on hand
- Neither route takes payment or contacts a supplier
- Simultaneous purchases and waste add up. Waste can't take stock below zero
- The event is saved just before stock changes. If the server stops between the two, an event can exist without its stock change, never the reverse
- The [assistant](workspace-assistant.md) can propose purchases, waste and recipe changes for owners and managers, and waste for employees
- The kind of record is fixed by the route and the service. Waste access can't be used to add a purchase

## Routes

- `/workspace/kitchen`
- `/api/workspace/ingredients`
- `/api/workspace/ingredients/[id]`
- `/api/workspace/recipes`
- `/api/workspace/inventory/purchase`
- `/api/workspace/inventory/waste`

Kitchen stock stays off the public shop and `/shop/[slug]` payloads.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-recipes-inventory.test.ts` covers stock changes, recipe uniqueness, scaled production needs, tenant isolation, and role limits. `tests/stores/assistant-stock.test.ts` covers simultaneous changes and stale edits.

## Out of scope

Automatic inventory deduction, supplier ordering, payments, SMS, live Kay & Rose stock, and production deploy.
