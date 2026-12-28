import assert from 'node:assert/strict'
import test from 'node:test'
import { BSON } from 'bson'
import { assistantTools, executeProposal, runTool, type Proposal, type ToolContext } from '@/lib/assistant/tools'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { calendarDateInTimeZone } from '@/lib/workspace/service'
import type { ShopRequest } from '@/lib/workspace/types'
import { defaultHours } from '@/lib/workspace/validation'

const now = '2026-05-01T00:00:00.000Z'
const day = '2026-05-02'
const actor = { userId: 'owner', name: 'PRIVATE Owner', email: 'owner@example.test' }
const draft = { title: 'Saturday pastries', detail: 'Fresh from the oven!\nAvailable this weekend.', plannedOn: null }
const stock = { name: 'Flour', unit: 'g' as const, onHandQuantity: 20, costPerUnitCents: null }
const product = { name: 'Bun', priceCents: 325, costCents: 100, dailyCapacity: 10, leadTimeHours: 12 }

async function fixture(store = new MemoryWorkspaceStore(), name = 'Little Loaves') {
  const { bakery, membership, locations } = await store.createBakeryWithOwner(actor.userId, {
    name, timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' },
    hours: defaultHours(), goals: { weeklyOrders: 15, weeklyRevenueCents: 30000 },
    locations: [{ name: 'Main', city: 'Boston', region: 'MA' }],
    voiceSample: 'PRIVATE voice sample', defaultLeadTimeHours: 24,
  }, now)
  const ctx = { actor, store, membership: { ...membership } }
  return { store, ctx, bakery, locationId: locations[0].id, membership }
}

async function seeded() {
  const base = await fixture()
  const { store, bakery, locationId } = base
  const item = await store.createCatalogItem(bakery.id, {
    ...product, description: 'PRIVATE description', photoUrl: 'https://example.test/private', photoId: '',
    locationCapacities: { [locationId]: 7 },
  }, now)
  const flour = await store.createIngredient(bakery.id, stock, now)
  const order: ShopRequest = {
    id: 'order-1', bakeryId: bakery.id, customerName: 'Robin Baker', email: 'buyer@example.test', phone: '617-555-1234',
    fulfillment: 'pickup', preferredDate: day, locationId, locationName: 'Main', notes: 'PRIVATE instructions',
    items: [{ catalogItemId: item.id, name: item.name, quantity: 3, unitPriceCents: item.priceCents }],
    estimatedSubtotalCents: 975, estimatedDeliveryFeeCents: 0, status: 'confirmed', createdAt: now, updatedAt: now,
  }
  await store.createRequest(order)
  await store.createRequest({ ...order, id: 'wait-1', status: 'waitlisted' })
  const recipe = {
    catalogItemId: item.id, yieldQuantity: 2, ingredients: [{ ingredientId: flour.id, quantity: 30, unit: 'g' }],
  }
  return { ...base, item, flour, order, recipe }
}

async function propose(ctx: ToolContext, name: string, args: unknown) {
  const { data, proposal } = await runTool(ctx, name, args)
  assert.ok(proposal)
  assert.deepEqual(data, { status: 'awaiting_confirmation', preview: proposal.preview })
  assert.doesNotMatch(JSON.stringify(data), /revision|userId|bakeryId|PRIVATE|example\.test/)
  const stored = BSON.deserialize(BSON.serialize(proposal)) as Proposal
  assert.deepEqual(stored, proposal)
  return stored
}

test('only allowed strict schemas are advertised; unknown tools and malformed or extra arguments fail closed', async () => {
  const { ctx } = await fixture()
  for (const tool of assistantTools(ctx)) {
    assert.equal(tool.strict, true)
    assert.equal(tool.type, 'function')
    assert.equal(tool.parameters?.additionalProperties, false)
    assert.deepEqual(tool.parameters?.required, Object.keys(tool.parameters!.properties as object))
    assert.doesNotMatch(tool.name, /delete|publish|approve|send|payment|admin|billing|deposit|restore|export/)
  }
  for (const name of ['toString', '__proto__', 'publish_campaign', 'delete_bakery']) {
    await assert.rejects(runTool(ctx, name, {}), WorkspaceValidationError)
  }
  for (const args of [null, [], 'bad', {}, { ...product, bakeryId: 'other' }, { ...product, listedOnShop: true },
    { ...product, priceCents: '500' }, { ...product, dailyCapacity: 2.5 }, { ...product, leadTimeHours: 169 },
    { ...product, costCents: NaN }, { ...product, name: '   ' }, { ...product, name: 'Hidden\u202Ename' }]) {
    await assert.rejects(runTool(ctx, 'propose_product', args), WorkspaceValidationError)
  }
  for (const detail of ['a@example.test', '617-555-1234', 'api key: not-a-key', 'x'.repeat(801)]) {
    await assert.rejects(runTool(ctx, 'propose_campaign_draft', { ...draft, detail }), WorkspaceValidationError)
  }
  await assert.rejects(runTool(ctx, 'get_sales', { period: null, startDate: '2026-02-30', endDate: day, locationId: null }), WorkspaceValidationError)
  await assert.rejects(runTool(ctx, 'get_bakery_profile', { bakeryId: 'x' }), WorkspaceValidationError)
})

test('fresh roles, actor and bakery are checked at discovery, invocation and execution', async () => {
  const { ctx, membership, store, bakery } = await fixture()
  const pending = await propose(ctx, 'propose_ingredient', stock)
  const other = await fixture(store, 'Other bakery')
  await assert.rejects(executeProposal(other.ctx, pending), WorkspaceValidationError)
  const wrong = { ...ctx, actor: { ...actor, userId: 'someone-else' } }
  assert.deepEqual(assistantTools(wrong), [])
  await assert.rejects(runTool(wrong, 'get_bakery_profile', {}), WorkspaceForbiddenError)
  membership.role = 'employee'
  await assert.rejects(runTool(ctx, 'propose_ingredient', stock), WorkspaceForbiddenError)
  await assert.rejects(executeProposal(ctx, pending), WorkspaceForbiddenError)
  const employee = { ...ctx, membership: { ...membership } }
  assert.deepEqual(assistantTools(employee).filter(tool => tool.name.startsWith('propose_')).map(tool => tool.name), ['propose_campaign_draft', 'propose_waste', 'propose_order_ready'])
  await assert.rejects(runTool(employee, 'propose_product', product), WorkspaceForbiddenError)
  await assert.rejects(executeProposal(employee, pending), WorkspaceForbiddenError)
  const campaign = await propose(employee, 'propose_campaign_draft', draft)
  await executeProposal(employee, campaign)
  assert.equal((await store.listCampaigns(bakery.id))[0].status, 'draft')
  assert.equal((await store.listIngredients(bakery.id)).length, 0)
  assert.equal((await store.listIngredients(other.bakery.id)).length, 0)
})

test('new drafts, ingredients and unlisted products bind the chosen bakery and reject duplicate or altered previews', async () => {
  const { store, bakery: first } = await fixture()
  const { ctx, bakery } = await fixture(store, 'Second bakery')
  const campaign = await propose(ctx, 'propose_campaign_draft', draft)
  const ingredient = await propose(ctx, 'propose_ingredient', stock)
  const catalog = await propose(ctx, 'propose_product', product)
  assert.ok(campaign.preview.includes(draft.detail))
  assert.match(catalog.preview, /Second bakery: .*\$3\.25.*\$1\.00.*up to 10 a day.*12 hours’ notice.*won’t be on your public shop/)
  assert.match((await propose(ctx, 'propose_product', { ...product, dailyCapacity: 0, leadTimeHours: null })).preview, new RegExp(`no daily limit, ${bakery.defaultLeadTimeHours} hours’ notice`))
  await assert.rejects(executeProposal(ctx, { ...catalog, preview: 'different' }), WorkspaceValidationError)
  await assert.rejects(executeProposal(ctx, { ...catalog, args: { ...product, priceCents: 1 } }), WorkspaceValidationError)
  await assert.rejects(executeProposal(ctx, { ...catalog, kind: 'list_catalog' }), WorkspaceValidationError)
  assert.deepEqual(await store.listCampaigns(bakery.id), [])
  assert.deepEqual(await store.listIngredients(bakery.id), [])
  assert.deepEqual(await store.listCatalog(bakery.id), [])
  for (const proposal of [campaign, ingredient, catalog]) {
    await executeProposal(ctx, proposal)
    await assert.rejects(executeProposal(ctx, proposal), WorkspaceValidationError)
  }
  assert.equal((await store.listCatalog(bakery.id))[0].listedOnShop, false)
  assert.equal((await store.listIngredients(bakery.id))[0].onHandQuantity, 20)
  assert.equal((await store.listCampaigns(bakery.id))[0].detail, draft.detail)
  assert.deepEqual(await store.listCatalog(first.id), [])
  assert.deepEqual(await store.listCampaigns(first.id), [])
  assert.deepEqual(await store.listIngredients(first.id), [])
})

test('ingredient changes, recipe creation and ready transition require owned, unchanged targets', async () => {
  const { ctx, store, flour, order, recipe, item } = await seeded()
  const other = await fixture(store, 'Different')
  const cost = { ingredientId: flour.id, unit: 'g', costPerUnitCents: 2 }
  const ready = { reference: 'ORDER1', change: 'ready' }
  await assert.rejects(runTool(other.ctx, 'propose_ingredient_cost', cost), WorkspaceNotFoundError)
  await assert.rejects(runTool(other.ctx, 'propose_order_change', ready), WorkspaceNotFoundError)
  await assert.rejects(runTool(other.ctx, 'propose_recipe', recipe), WorkspaceNotFoundError)
  const foreign = await store.createIngredient(other.bakery.id, stock, now)
  for (const ingredients of [[{ ...recipe.ingredients[0], ingredientId: foreign.id }], [...recipe.ingredients, ...recipe.ingredients],
    [{ ...recipe.ingredients[0], unit: 'kg' }], [{ ...recipe.ingredients[0], notes: 'extra' }]]) {
    await assert.rejects(runTool(ctx, 'propose_recipe', { ...recipe, ingredients }), WorkspaceValidationError)
  }
  await assert.rejects(runTool(ctx, 'propose_order_change', { reference: 'WAIT1', change: 'ready' }), WorkspaceValidationError)
  const stale = await propose(ctx, 'propose_ingredient_cost', cost)
  await store.updateIngredient({ ...flour, onHandQuantity: 99 }) // changed even with identical timestamp
  await assert.rejects(executeProposal(ctx, stale), WorkspaceValidationError)
  await executeProposal(ctx, await propose(ctx, 'propose_ingredient_cost', cost))
  assert.equal((await store.getIngredient(flour.id))?.costPerUnitCents, 2)
  assert.equal((await store.getIngredient(flour.id))?.onHandQuantity, 99)
  const pending = await propose(ctx, 'propose_recipe', recipe)
  assert.match(pending.preview, /Bun.*yield 2.*\n30 g "Flour"/)
  assert.equal(await store.getRecipeByCatalogItem(item.bakeryId, item.id), null)
  await executeProposal(ctx, pending)
  await assert.rejects(executeProposal(ctx, pending), WorkspaceValidationError)
  const transition = await propose(ctx, 'propose_order_change', ready)
  assert.equal((await store.getRequest(order.id))?.status, 'confirmed')
  await executeProposal(ctx, transition)
  assert.equal((await store.getRequest(order.id))?.status, 'ready')
  await assert.rejects(executeProposal(ctx, transition), WorkspaceValidationError)
})

test('the write itself rejects concurrent stock, order or recipe changes after preview revalidation', async () => {
  const { store, ctx, flour, order, recipe } = await seeded()
  const cost = await propose(ctx, 'propose_ingredient_cost', { ingredientId: flour.id, unit: 'g', costPerUnitCents: 2 })
  const ready = await propose(ctx, 'propose_order_change', { reference: 'ORDER1', change: 'ready' })
  const create = await propose(ctx, 'propose_recipe', recipe)
  const update = store.updateIngredient.bind(store)
  store.updateIngredient = async (row, expected) => {
    await update({ ...flour, onHandQuantity: 123 })
    return update(row, expected)
  }
  await assert.rejects(executeProposal(ctx, cost), WorkspaceValidationError)
  assert.equal((await store.getIngredient(flour.id))?.onHandQuantity, 123)
  const transition = store.updateRequestStatus.bind(store)
  store.updateRequestStatus = async (id, status, at, expected) => {
    await transition(id, 'completed', at)
    return transition(id, status, at, expected)
  }
  await assert.rejects(executeProposal(ctx, ready), WorkspaceValidationError)
  assert.equal((await store.getRequest(order.id))?.status, 'completed')
  const save = store.saveRecipe.bind(store)
  store.saveRecipe = async (row, guard) => {
    await save({ ...row, id: 'concurrent', notes: 'Keep these notes.' })
    return save(row, guard)
  }
  await assert.rejects(executeProposal(ctx, create), WorkspaceValidationError)
  assert.equal((await store.listRecipes(ctx.membership.bakeryId)).length, 1)
  assert.equal((await store.getRecipe('concurrent'))?.notes, 'Keep these notes.')
})

test('names are found in singular or plural and in any word order, without matching different products', async () => {
  const { ctx, store, bakery } = await fixture()
  for (const name of ['Cinnamon Roll', 'Sourdough Loaf', 'Oat Cookies', 'Cherry Pie', 'Pizza']) {
    await store.createCatalogItem(bakery.id, { ...product, name, photoUrl: '', photoId: '' }, now)
  }
  const find = async (query: string) => {
    const { data } = await runTool(ctx, 'list_catalog', { query, page: 1 })
    return (data as { products: { name: string }[] }).products.map(row => row.name)
  }
  for (const query of ['cinnamon rolls', 'Cinnamon Roll', 'rolls, cinnamon', 'cinn']) assert.deepEqual(await find(query), ['Cinnamon Roll'], query)
  assert.deepEqual(await find('sourdough loaves'), ['Sourdough Loaf'])
  assert.deepEqual(await find('oat cookie'), ['Oat Cookies'])
  assert.deepEqual(await find('cherry pies'), ['Cherry Pie'])
  for (const query of ['cinnamon buns', 'pies and rolls', '--']) assert.deepEqual(await find(query), [], query)
})

test('sales answers name their dates and location, and their parts add up without raw names', async () => {
  const { ctx, store, bakery, locationId } = await seeded()
  const { locations } = await store.updateBakery(bakery.id, {
    ...bakery, locations: [{ name: 'Main', city: 'Boston', region: 'MA' }, { name: 'Harbor', city: 'Boston', region: 'MA' }],
  }, now)
  const harbor = locations.find(({ name }) => name === 'Harbor')!.id
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  await store.importSales(bakery.id, [
    { itemName: 'Bun', quantity: 2, revenueCents: 600, soldOn: today, locationId },
    { itemName: 'PRIVATE imported row', quantity: 1, revenueCents: 100, soldOn: today, locationId: harbor },
    { itemName: 'Bun', quantity: 50, revenueCents: 15000, soldOn: today, periodStart: '2026-01-01', locationId: harbor },
  ], now)
  type Answer = Record<string, any>
  const ask = async (args: Answer) => (await runTool(ctx, 'get_sales', { period: null, startDate: null, endDate: null, locationId: null, ...args })).data as Answer
  const week = await ask({ period: '7-days' })
  assert.deepEqual([week.period, week.location, week.endDate, week.revenueCents, week.notCounted.revenueCents], ['Last 7 days', 'All locations', today, 700, 15000])
  assert.equal(week.products[0].revenueCents + week.otherProducts.revenueCents + week.namesNotInProducts.revenueCents + week.customAmounts.revenueCents, week.revenueCents)
  assert.deepEqual(week.products.map((row: Answer) => [row.name, row.averagePriceCents]), [['Bun', 300]])
  assert.deepEqual(week.byLocation, [{ name: 'Main', quantity: 2, revenueCents: 600 }, { name: 'Harbor', quantity: 1, revenueCents: 100 }])
  assert.doesNotMatch(JSON.stringify(week), /PRIVATE/)
  const one = await ask({ period: 'all', locationId: harbor })
  assert.deepEqual([one.location, one.revenueCents, one.startDate], ['Harbor', 15100, '2026-01-01'])
  assert.match(one.datesCovered, /Jan 1/)
  assert.equal(((await runTool(ctx, 'get_trends', {})).data as Answer).importedSales.current.revenueCents, week.revenueCents)
  for (const args of [{}, { startDate: today }, { period: 'all', startDate: today, endDate: today }]) await assert.rejects(ask(args), WorkspaceValidationError)
  await assert.rejects(ask({ period: 'all', locationId: 'foreign' }), WorkspaceNotFoundError)
})

test('all reads use bounded projections; no contact, tracking, import or free-text fields reach the model', async () => {
  const { ctx, store, bakery, locationId, order, recipe } = await seeded()
  await executeProposal(ctx, await propose(ctx, 'propose_recipe', recipe))
  await store.createInvoice(buildInvoiceFromRequest(bakery, order, now, 'invoice-1'))
  await store.createCampaign(bakery.id, actor.userId, 'buyer@example.test', 'PRIVATE body', now)
  await store.createAnalyticsEvent({
    id: 'event-1', bakeryId: bakery.id, name: 'page_view', path: '/PRIVATE', surface: 'shop', createdAt: new Date().toISOString(),
  })
  await store.importSales(bakery.id, [
    { itemName: 'Bun', quantity: 2, revenueCents: 650, soldOn: day },
    { itemName: 'PRIVATE imported row', quantity: 1, revenueCents: 100, soldOn: day },
  ], now)
  for (let index = 0; index < 30; index++) await store.createIngredient(bakery.id, { ...stock, name: `Salt ${index}` }, now)
  store.listAiContextImports = async () => { throw new Error('Do not load import excerpts') }
  const args: Record<string, unknown> = {
    get_bakery_profile: {}, list_catalog: { query: null, page: 1 }, get_capacity: { date: day, locationId, query: null, page: 1 },
    list_inventory: { query: null, page: 1 }, list_recipes: { query: null, page: 1 }, list_orders: { customer: null, reference: null, date: day, status: null, item: null, locationId, page: 1 },
    get_production: { date: day, locationId }, get_sales: { period: null, startDate: day, endDate: day, locationId: null }, get_report: {},
    list_campaigns: {}, get_invoices: {}, get_trends: {}, get_analytics: {},
  }
  for (const { name } of assistantTools(ctx).filter(tool => !tool.name.startsWith('propose_'))) {
    const { data, proposal } = await runTool(ctx, name, args[name])
    assert.equal(proposal, undefined)
    const output = JSON.stringify(data)
    assert.doesNotMatch(output, /PRIVATE|buyer|example\.test|617-555|customerName|bakeryId|createdBy|voiceSample|photoUrl|notes|email|phone/i)
    assert.ok(output.length < 6000)
    if (name === 'get_capacity') assert.match(output, /"remaining":4/)
    if (name === 'get_production') assert.match(output, /"shortfall":25/)
    if (name === 'list_orders') assert.match(output, /"waitlisted":1.*"customer":"Robin Baker"/)
    else assert.doesNotMatch(output, /Robin/)
    if (name === 'get_invoices') assert.match(output, /"outstandingCents":975/)
    if (name === 'get_report') assert.match(output, /"importedSalesRevenueCents":750/)
    if (name === 'get_sales') assert.match(output, /"revenueCents":750/)
    if (name === 'get_analytics') assert.match(output, /"page_view":1/)
    if (name === 'list_inventory') assert.equal((data as { ingredients: unknown[] }).ingredients.length, 20)
  }
  await assert.rejects(runTool(ctx, 'get_production', { date: day, locationId: 'foreign' }), WorkspaceNotFoundError)
})
