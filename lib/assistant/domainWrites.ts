import {
  choice, date, flag, id, integer, invalid, label, lines, nullable, object, own, reference, type Scope, target, text, write,
} from '@/lib/assistant/domain'
import { emailKind } from '@/lib/orderEmail/types'
import { expandLocationCapacities, requestFitsCapacity, waitlistPromotions } from '@/lib/workspace/capacity'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { applyInventoryDelta } from '@/lib/workspace/inventory'
import { buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { orderReference, ordersByReference } from '@/lib/workspace/orderReference'
import {
  addCatalogItem, addIngredient, calendarDateInTimeZone, catalogInputOf, recordIngredientPurchase, recordIngredientWaste,
  saveCampaignDraft, saveRecipe, updateCatalogItem, updateIngredient, updateShopRequestStatus,
} from '@/lib/workspace/service'
import {
  INGREDIENT_UNITS, type Bakery, type CatalogItem, type IngredientUnit, type Invoice, type RequestStatus, type ShopRequest,
} from '@/lib/workspace/types'
import {
  parseCampaignDraftInput, parseCatalogItemInput, parseIngredientInput, parseInventoryEventInput, parseRecipeInput,
} from '@/lib/workspace/validation'

function money(cents: number | null | undefined) {
  return cents == null ? 'not recorded' : `$${(cents / 100).toFixed(2)}`
}

function named(value: string) {
  const safe = label(value)
  if (safe === '[redacted]') invalid('Review this record directly in the workspace.')
  return JSON.stringify(safe)
}

function assertNew(rows: { name: string }[], name: string) {
  if (rows.some(row => row.name.trim().toLowerCase() === name.toLowerCase())) {
    invalid('A record with this name already exists.')
  }
}

function capacity(value: number) {
  return value ? `${value}` : 'no limit'
}

function publicWarning({ storefront }: Bakery, item: CatalogItem, listed: boolean, priceCents: number): string[] {
  if (!listed) return item.listedOnShop ? ['It disappears from your public shop and site. Existing orders stay.'] : []
  const live = storefront.enabled || storefront.siteEnabled
  const when = `${live ? 'as soon as you confirm' : 'once your shop or site is turned on'}${item.seasonal ? ', during your seasonal window' : ''}`
  return [
    item.listedOnShop
      ? `Publicly visible: this product is listed, so customers see changes to its price or description ${when}.`
      : `Publicly visible: customers will see this product, its price and its description ${when}.`,
    ...(priceCents === 0 ? ['Its price is $0.00.'] : []),
  ]
}

const ORDER_CHANGES = ['confirm', 'decline', 'ready', 'complete', 'move_to_requests'] as const
type OrderChange = (typeof ORDER_CHANGES)[number]

function orderChange(change: OrderChange): { from: RequestStatus[]; to: RequestStatus; verb: string } {
  switch (change) {
    case 'confirm': return { from: ['requested'], to: 'confirmed', verb: 'Confirm' }
    case 'decline': return { from: ['waitlisted', 'requested', 'confirmed'], to: 'declined', verb: 'Decline' }
    case 'ready': return { from: ['confirmed'], to: 'ready', verb: 'Mark ready:' }
    case 'complete': return { from: ['ready'], to: 'completed', verb: 'Complete' }
    case 'move_to_requests': return { from: ['waitlisted'], to: 'requested', verb: 'Move to requests:' }
    default: {
      const exhaustive: never = change
      return exhaustive
    }
  }
}

// What updateShopRequestStatus will also do. Keep the two in step.
async function orderEffects(
  { store, bakery, bakeryId }: Scope, change: OrderChange, order: ShopRequest, requests: ShopRequest[], invoice: Invoice | null,
): Promise<string[]> {
  switch (change) {
    case 'confirm': {
      if (invoice) return ['Its invoice already exists and stays as it is.']
      const { totalCents, depositDueCents } = buildInvoiceFromRequest(bakery, order, '', '')
      return [`Creates an invoice record for ${money(totalCents)}${depositDueCents ? `, with a ${money(depositDueCents)} deposit due` : ''}.`]
    }
    case 'decline': {
      const effects: string[] = []
      if (invoice && invoice.status !== 'void') effects.push(`Voids its ${money(invoice.totalCents)} invoice.`)
      if (invoice?.depositRecordedCents) {
        effects.push(`A ${money(invoice.depositRecordedCents)} deposit is recorded. DoughForge won’t refund it.`)
      }
      const catalog = own(bakeryId, await store.listCatalog(bakeryId))
      const after = requests.map(row => row.id === order.id ? { ...row, status: 'declined' as const } : row)
      const promoted = waitlistPromotions(catalog, after, order.preferredDate).map(row => orderReference(row.id))
      if (promoted.length) effects.push(`Moves from the waitlist to requests, because they now fit: ${promoted.join(', ')}.`)
      return [...effects, 'A declined order can’t be reopened.']
    }
    case 'ready': return []
    case 'complete': return [
      'Counts as a completed sale in your reports.',
      ...(invoice && invoice.status !== 'void' && invoice.balanceDueCents > 0 ? [`${money(invoice.balanceDueCents)} is still due on its invoice.`] : []),
    ]
    case 'move_to_requests': {
      if (!requestFitsCapacity(own(bakeryId, await store.listCatalog(bakeryId)), requests, order)) {
        invalid('This order still doesn’t fit the remaining capacity for that day.')
      }
      return ['Takes up capacity for that day. You still need to confirm it.']
    }
    default: {
      const exhaustive: never = change
      return exhaustive
    }
  }
}

const STOCK_CHANGES = ['purchase', 'waste'] as const
const stockFields = { ingredientId: id, unit: choice(INGREDIENT_UNITS), quantity: integer(1), occurredOn: nullable(date), note: nullable(text(200)) }

async function planStock({ store, actor, bakery, bakeryId }: Scope, args: {
  kind: (typeof STOCK_CHANGES)[number]; ingredientId: string; unit: IngredientUnit; quantity: number
  totalCostCents: number | null; occurredOn: string | null; note: string | null
}) {
  const { kind, quantity, unit } = args
  const current = target(bakeryId, args.ingredientId, await store.getIngredient(args.ingredientId))
  if (current.unit !== unit) invalid(`This ingredient is counted in ${current.unit}.`)
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  const occurredOn = args.occurredOn ?? today
  if (occurredOn > today) invalid('Stock changes can’t have a future date.')
  if (kind === 'waste' && args.totalCostCents !== null) invalid('Costs are recorded for purchases only.')
  const after = applyInventoryDelta(current.onHandQuantity, kind, quantity)
  if (after < 0) invalid(`Only ${current.onHandQuantity} ${unit} is on hand.`)
  if (after > 1_000_000) invalid('That is more stock than one ingredient can hold.')
  const input = parseInventoryEventInput({
    ingredientId: current.id, quantity, occurredOn, costCents: args.totalCostCents, note: args.note ?? '',
  }, kind)
  const record = kind === 'purchase' ? recordIngredientPurchase : recordIngredientWaste
  const what = `${kind === 'purchase' ? 'purchase' : 'waste'} of ${quantity} ${unit} ${named(current.name)}`
  return {
    preview: [
      `Record ${what} on ${occurredOn}.`,
      `Stock goes from ${current.onHandQuantity} ${unit} to ${after} ${unit}.`,
      ...(kind === 'purchase' ? [`Total cost: ${money(input.costCents)}. The saved cost per ${unit} stays at ${money(current.costPerUnitCents)}. Nothing is ordered or paid.`] : []),
      ...(input.note ? [`Note: ${input.note}`] : []),
    ].join('\n'),
    summary: `Record ${what}`,
    targetId: current.id,
    version: [current.createdAt, current.updatedAt, current.onHandQuantity],
    apply: () => record(store, actor, input, bakeryId, current),
  }
}

async function planOrder(ctx: Scope, args: { reference: string; change: OrderChange }) {
  const { store, actor, bakeryId } = ctx
  const requests = own(bakeryId, await store.listRequests(bakeryId))
  const [order, ...others] = ordersByReference(requests, args.reference)
  if (!order) throw new WorkspaceNotFoundError()
  if (others.length) invalid('More than one order starts with this reference. Use the full reference.')
  const { from, to, verb } = orderChange(args.change)
  if (!from.includes(order.status)) invalid(`This order is ${order.status}.`)
  const invoice = await store.getInvoiceByRequest(order.id)
  const effects = await orderEffects(ctx, args.change, order, requests, invoice)
  const lines = order.items.slice(0, 8).map(line => `${line.quantity} × ${label(line.name)}`)
  if (order.items.length > lines.length) lines.push(`${order.items.length - lines.length} more`)
  return {
    preview: [
      `${verb} order ${orderReference(order.id)} (now ${order.status}).`,
      `${date.parse(order.preferredDate)}, ${order.fulfillment === 'pickup' ? 'pickup' : 'local delivery'}${order.locationName ? `, ${label(order.locationName)}` : ''}. ${money(order.estimatedSubtotalCents + order.estimatedDeliveryFeeCents)}: ${lines.join(', ')}.`,
      ...effects, emailKind(to) ? 'Nobody is charged. Emailing the customer is a separate choice on the review card.' : 'Nobody is messaged or charged.',
    ].join('\n'),
    summary: `${verb} order ${orderReference(order.id)}`,
    targetId: order.id,
    version: [order.id, order.createdAt, order.updatedAt, order.locationId, order.items, invoice && [invoice.id, invoice.updatedAt]],
    apply: () => updateShopRequestStatus(store, actor, order.id, to, bakeryId, order),
  }
}

async function orderCustomer({ store, bakeryId }: Scope, orderId: string) {
  return target(bakeryId, orderId, await store.getRequest(orderId)).customerName.slice(0, 120)
}

export const writes = {
  propose_campaign_draft: write(
    'Create a private campaign draft, with the day to post it or null. Never approves, publishes or sends.',
    ['read-campaigns', 'write-campaigns'], { title: text(120), detail: text(800, true), plannedOn: nullable(date) },
    async ({ store, actor, bakery, bakeryId }, args) => {
      const input = parseCampaignDraftInput(args)
      if (args.plannedOn && args.plannedOn < calendarDateInTimeZone(new Date(), bakery.timezone)) invalid('Choose today or a later day to post.')
      const existing = own(bakeryId, await store.listCampaigns(bakeryId))
      if (existing.some(row => row.title === input.title && row.detail === input.detail)) {
        invalid('This campaign already exists.')
      }
      return {
        preview: `Save campaign draft ${named(input.title)}${args.plannedOn ? ` for ${args.plannedOn}` : ''} (no send or publication).\n${input.detail}`,
        summary: 'Create a campaign draft',
        apply: () => saveCampaignDraft(store, actor, input, { bakeryId }),
      }
    },
  ),

  propose_ingredient: write(
    'Create an inventory ingredient. Use null for unknown unit cost.',
    ['read-inventory', 'write-inventory'],
    { name: text(80), unit: choice(INGREDIENT_UNITS), onHandQuantity: integer(), costPerUnitCents: nullable(integer()) },
    async ({ store, actor, bakeryId }, args) => {
      const input = parseIngredientInput(args)
      assertNew(own(bakeryId, await store.listIngredients(bakeryId)), input.name)
      return {
        preview: `Add ingredient ${named(input.name)}: ${input.onHandQuantity} ${input.unit} on hand; cost per ${input.unit}: ${money(input.costPerUnitCents)}.`,
        summary: 'Add an ingredient',
        apply: () => addIngredient(store, actor, input, bakeryId),
      }
    },
  ),

  propose_product: write(
    'Create an unlisted catalog product, pickup and local delivery, when the owner has given the price. Capacity per location; 0 means uncapped. Unknown cost = null. Notice hours not given = null, for the bakery’s usual.',
    ['read-catalog', 'write-catalog'],
    { name: text(80), priceCents: integer(), costCents: nullable(integer()), dailyCapacity: integer(0, 10000), leadTimeHours: nullable(integer(0, 168)) },
    async ({ store, actor, bakery, bakeryId }, args) => {
      if (args.priceCents === 0 || args.costCents === 0) invalid('A new product needs a real price and cost. Work them out with the owner first.')
      const input = parseCatalogItemInput({ ...args, leadTimeHours: args.leadTimeHours ?? bakery.defaultLeadTimeHours, listedOnShop: false, fulfillment: 'both' })
      assertNew(own(bakeryId, await store.listCatalog(bakeryId)), input.name)
      const locations = own(bakeryId, await store.listLocations(bakeryId))
      return {
        preview: `Add product ${named(input.name)}: price ${money(input.priceCents)}, cost ${money(input.costCents)}, ${input.dailyCapacity ? `up to ${input.dailyCapacity} a day${locations.length > 1 ? ' at each location' : ''}` : 'no daily limit'}, ${input.leadTimeHours} hours’ notice, pickup and local delivery. It won’t be on your public shop until you turn that on.`,
        summary: `Add product ${named(input.name)}`,
        version: locations.map(row => row.id).sort(),
        apply: () => addCatalogItem(store, actor, input, bakeryId),
      }
    },
  ),

  propose_product_change: write(
    'Change an existing product: price, cost, description, public listing, or daily capacity at named locations (0 = uncapped). Give only what changes and null for the rest; everything else stays. A listed product is public.',
    ['read-catalog', 'write-catalog'],
    {
      catalogItemId: id, priceCents: nullable(integer()), costCents: nullable(integer()), description: nullable(text(500, true)),
      listedOnShop: nullable(flag), capacities: nullable(lines(object({ locationId: id, dailyCapacity: integer(0, 10_000) }), 20)),
    },
    async ({ store, actor, bakery, bakeryId }, args) => {
      const item = target(bakeryId, args.catalogItemId, await store.getCatalogItem(args.catalogItemId))
      const locations = own(bakeryId, await store.listLocations(bakeryId))
      const input = catalogInputOf(item)
      const changes: string[] = []
      if (args.priceCents !== null && args.priceCents !== item.priceCents) {
        changes.push(`Price: ${money(item.priceCents)} to ${money(args.priceCents)}`)
        input.priceCents = args.priceCents
      }
      if (args.costCents !== null && args.costCents !== item.costCents) {
        changes.push(`Cost (private): ${money(item.costCents)} to ${money(args.costCents)}`)
        input.costCents = args.costCents
      }
      if (args.description !== null && args.description !== item.description) {
        changes.push(`${item.description ? 'Replace the description with' : 'Description'}:\n${args.description}`)
        input.description = args.description
      }
      const listed = args.listedOnShop ?? item.listedOnShop
      if (listed !== item.listedOnShop) {
        changes.push(listed ? 'Show it on your public shop' : 'Take it off your public shop')
        input.listedOnShop = listed
      }
      if (args.capacities) {
        const wanted = new Map(args.capacities.map(row => [row.locationId, row.dailyCapacity]))
        if (wanted.size !== args.capacities.length || args.capacities.some(row => !locations.some(({ id }) => id === row.locationId))) {
          invalid('Check the location IDs and give each location once.')
        }
        // Start from every location so none loses its capacity.
        const before = expandLocationCapacities(item, locations)
        const after = { ...before, ...Object.fromEntries(wanted) }
        if (locations.some(({ id }) => before[id] !== after[id])) {
          changes.push(...locations.map(({ id, name }) => `Daily capacity at ${named(name)}: ${before[id] === after[id]
            ? `stays ${capacity(before[id])}` : `${capacity(before[id])} to ${capacity(after[id])}`}`), 'Existing orders stay as they are.')
          input.locationCapacities = after
        }
      }
      if (!changes.length) invalid('The product already looks like this.')
      return {
        preview: [`Change ${named(item.name)}:`, ...changes, 'Everything else stays the same.', ...publicWarning(bakery, item, listed, input.priceCents)].join('\n'),
        summary: `Change product ${named(item.name)}`,
        targetId: item.id,
        version: [item, locations.map(row => row.id).sort()],
        apply: () => updateCatalogItem(store, actor, item.id, input, bakeryId, item),
      }
    },
  ),

  propose_ingredient_cost: write(
    'Change only an existing ingredient’s unit cost, not its stock. Use the ID and unit from list_inventory.',
    ['read-inventory', 'write-inventory'],
    { ingredientId: id, unit: choice(INGREDIENT_UNITS), costPerUnitCents: integer() },
    async ({ store, actor, bakeryId }, { ingredientId, unit, costPerUnitCents }) => {
      const current = target(bakeryId, ingredientId, await store.getIngredient(ingredientId))
      if (current.unit !== unit || current.costPerUnitCents === costPerUnitCents) invalid('Check the current ingredient unit and cost.')
      const input = parseIngredientInput({ name: current.name, unit, onHandQuantity: current.onHandQuantity, costPerUnitCents })
      if (input.name !== current.name) invalid()
      return {
        preview: `Change ${named(current.name)} cost per ${unit} from ${money(current.costPerUnitCents)} to ${money(costPerUnitCents)}. Stock stays at ${input.onHandQuantity} ${unit}.`,
        summary: `Change the unit cost of ${named(current.name)}`,
        targetId: ingredientId,
        version: [current.createdAt, current.updatedAt],
        apply: () => updateIngredient(store, actor, ingredientId, input, bakeryId, current),
      }
    },
  ),

  propose_recipe: write(
    'Create a recipe for a product that has none. Use catalog and inventory IDs; quantities are per batch in the inventory units.',
    ['read-catalog', 'read-inventory', 'write-inventory'],
    {
      catalogItemId: id, yieldQuantity: integer(1),
      ingredients: lines(object({ ingredientId: id, quantity: integer(1), unit: choice(INGREDIENT_UNITS) }), 12),
    },
    async ({ store, actor, bakeryId }, args) => {
      const input = parseRecipeInput(args)
      const item = target(bakeryId, input.catalogItemId, await store.getCatalogItem(input.catalogItemId))
      if (await store.getRecipeByCatalogItem(bakeryId, item.id)) invalid('This product already has a recipe.')
      if (new Set(input.ingredients.map(line => line.ingredientId)).size !== input.ingredients.length) invalid()
      const inventory = own(bakeryId, await store.listIngredients(bakeryId))
      const ingredients = args.ingredients.map(({ ingredientId, quantity, unit }) => {
        const ingredient = inventory.find(row => row.id === ingredientId)
        if (!ingredient || ingredient.unit !== unit) invalid('Check inventory IDs and units.')
        return { line: `${quantity} ${unit} ${named(ingredient.name)}`, updatedAt: ingredient.updatedAt }
      })
      return {
        preview: `Add recipe for ${named(item.name)} (${item.id}), yield ${input.yieldQuantity} per batch:\n${ingredients.map(row => row.line).join('\n')}`,
        summary: `Add a recipe for ${named(item.name)}`,
        targetId: item.id,
        version: [item.updatedAt, ingredients.map(row => row.updatedAt)],
        apply: () => saveRecipe(store, actor, input, bakeryId, { createOnly: true }),
      }
    },
  ),

  propose_stock_change: write(
    'Record an ingredient purchase (adds stock) or waste (removes stock). Whole numbers in the inventory unit: ask when the user gives another unit or a part amount. totalCostCents is for the whole purchase; null for waste or unknown. Null date = today.',
    ['read-inventory', 'write-inventory'], { kind: choice(STOCK_CHANGES), totalCostCents: nullable(integer()), ...stockFields }, planStock,
  ),

  propose_waste: write(
    'Record ingredient waste (removes stock). Whole numbers in the inventory unit: ask when the user gives another unit or a part amount. Null date = today.',
    ['read-inventory', 'record-waste'], stockFields,
    (ctx, args) => planStock(ctx, { ...args, kind: 'waste', totalCostCents: null }),
    { unless: 'write-inventory' },
  ),

  propose_recipe_change: write(
    'Change an existing recipe: yield, ingredient amounts, added or removed ingredients. Give only what changes and null for the rest; everything else stays. Amounts are per batch in inventory units.',
    ['read-catalog', 'read-inventory', 'write-inventory'],
    {
      catalogItemId: id, yieldQuantity: nullable(integer(1)),
      setIngredients: nullable(lines(object({ ingredientId: id, quantity: integer(1), unit: choice(INGREDIENT_UNITS) }), 12)),
      removeIngredientIds: nullable(lines(id, 12)),
    },
    async ({ store, actor, bakeryId }, args) => {
      const item = target(bakeryId, args.catalogItemId, await store.getCatalogItem(args.catalogItemId))
      const recipe = await store.getRecipeByCatalogItem(bakeryId, item.id)
      if (!recipe) invalid('This product has no recipe yet.')
      const inventory = new Map(own(bakeryId, await store.listIngredients(bakeryId)).map(row => [row.id, row]))
      const set = args.setIngredients ?? []
      const remove = args.removeIngredientIds ?? []
      const touched = [...set.map(line => line.ingredientId), ...remove]
      if (new Set(touched).size !== touched.length) invalid('Give each ingredient once.')

      const amounts = new Map(recipe.ingredients.map(line => [line.ingredientId, line.quantity]))
      const changes: string[] = []
      if (args.yieldQuantity !== null && args.yieldQuantity !== recipe.yieldQuantity) {
        changes.push(`Yield: ${recipe.yieldQuantity} to ${args.yieldQuantity} per batch`)
      }
      for (const { ingredientId, quantity, unit } of set) {
        const ingredient = inventory.get(ingredientId)
        if (!ingredient || ingredient.unit !== unit) invalid('Check inventory IDs and units.')
        const before = recipe.ingredients.find(line => line.ingredientId === ingredientId)
        if (before?.quantity === quantity && before.unit === unit) continue
        changes.push(before
          ? `${named(ingredient.name)}: ${before.quantity} ${before.unit} to ${quantity} ${unit}`
          : `Add ${quantity} ${unit} ${named(ingredient.name)}`)
        amounts.set(ingredientId, quantity)
      }
      for (const ingredientId of remove) {
        const line = recipe.ingredients.find(entry => entry.ingredientId === ingredientId)
        if (!line) invalid('That ingredient isn’t in this recipe.')
        changes.push(`Remove ${named(line.name)}`)
        amounts.delete(ingredientId)
      }
      if (!changes.length) invalid('The recipe already looks like this.')
      if (!amounts.size) invalid('A recipe needs at least one ingredient.')
      const kept = recipe.ingredients.filter(line => !touched.includes(line.ingredientId))
      // Saving takes each unit from inventory, which would silently turn 30 g into 30 kg.
      if (kept.some(line => inventory.get(line.ingredientId)?.unit !== line.unit)) {
        invalid('Another ingredient in this recipe was removed or changed unit. Fix it in the kitchen first.')
      }
      const input = parseRecipeInput({
        catalogItemId: item.id, yieldQuantity: args.yieldQuantity ?? recipe.yieldQuantity, notes: recipe.notes,
        ingredients: Array.from(amounts, ([ingredientId, quantity]) => ({ ingredientId, quantity })),
      })
      return {
        preview: `Change the recipe for ${named(item.name)}:\n${changes.join('\n')}\n${kept.length} other ${kept.length === 1 ? 'ingredient' : 'ingredients'} and the recipe notes stay the same.`,
        summary: `Change the recipe for ${named(item.name)}`,
        targetId: item.id,
        version: [recipe, item.updatedAt],
        apply: () => saveRecipe(store, actor, input, bakeryId, { expected: recipe }),
      }
    },
  ),

  propose_order_change: write(
    'Confirm, decline, mark ready or complete one order, or move it from the waitlist to requests. Only when the user identifies that exact order; use its short reference from list_orders. Charges nobody. You can’t send, address or word emails: for confirm and ready, the user chooses on the review card.',
    ['read-requests', 'write-requests', 'read-catalog', 'read-invoices'], { reference, change: choice(ORDER_CHANGES) },
    planOrder, { customer: orderCustomer, email: ({ change }) => emailKind(orderChange(change).to) },
  ),

  propose_order_ready: write(
    'Mark one confirmed order ready. Only when the user identifies that exact order; use its short reference from list_orders. Other order changes need an owner or manager.',
    ['read-requests', 'mark-orders-ready', 'read-invoices'], { reference },
    (ctx, args) => planOrder(ctx, { ...args, change: 'ready' }), { customer: orderCustomer, unless: 'write-requests', email: () => 'ready' },
  ),
}
