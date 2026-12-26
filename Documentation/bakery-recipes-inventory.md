# Recipes, ingredient purchases, inventory, and waste

Experimental bakery kitchen records. DoughForge does not buy ingredients, charge cards, or subtract stock when a request is confirmed.

## Ingredients and stock

- Quantities are whole numbers in `g`, `kg`, `oz`, `lb`, `ml`, `l`, `each`, `cup`, `tbsp`, or `tsp`
- Owners and managers can add or edit ingredients at `/workspace/kitchen`
- Employees can read inventory. They cannot change stock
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

`tests/workspace-recipes-inventory.test.ts` covers stock changes, recipe uniqueness, scaled production needs, tenant isolation, and role limits.

## Out of scope

Automatic inventory deduction, supplier ordering, payments, SMS, live Kay & Rose stock, and production deploy.
