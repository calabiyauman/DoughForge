import assert from 'node:assert/strict'
import test from 'node:test'
import { FakeMongo } from '../helpers/FakeMongo'
import { createDemoWorld, readDemo } from '@/lib/demo/backend'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { describeLeftAfterCost } from '@/lib/workspace/productCost'
import { buildLocalRecommendations } from '@/lib/workspace/recommendations'
import { buildLocalBakeryReport } from '@/lib/workspace/reporting'
import { CUSTOM_AMOUNT_SALE, sumQuantity } from '@/lib/workspace/sales'
import { parseSalesImportInput } from '@/lib/workspace/salesImport'
import { earlierImports, LEAVE_OUT, NO_LOCATION } from '@/lib/workspace/salesLocations'
import { buildSalesReport, dateSpan, goalNotes, salesDates, summarizeSales } from '@/lib/workspace/salesReport'
import {
  confirmSalesImport, exportBakeryBackup, previewSalesImport, restoreBakeryFromBackup, setSalesImportLocation,
} from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { SALES_PERIODS, type CatalogItem, type SalesRow, type SalesSummary, type ShopRequest } from '@/lib/workspace/types'
import { defaultHours } from '@/lib/workspace/validation'

const now = '2026-05-01T00:00:00.000Z'
const today = '2026-05-31'
const actor = { userId: 'owner', name: 'Owner', email: 'owner@example.test' }
const file = 'item,quantity,revenue,date\nBun,2,6.50,2026-05-01\nBun,2,6.50,2026-05-01\nRoll,1,3,2026-05-02'

async function bakery(store: WorkspaceStore, names = ['North', 'South'], userId = actor.userId) {
  const created = await store.createBakeryWithOwner(userId, {
    name: 'Little Loaves', timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: defaultHours(),
    goals: { weeklyOrders: 15, weeklyRevenueCents: 30000 }, locations: names.map(name => ({ name, city: 'Boston', region: 'MA' })),
    voiceSample: '', defaultLeadTimeHours: 24,
  }, now)
  const [north, south] = created.locations.map(({ id }) => id)
  return { ...created, north, south }
}

async function check(store: WorkspaceStore, csv: string, choices: Record<string, unknown> = {}) {
  const { preview, run } = await planned(store, csv, choices)
  return { preview, sales: (await run()).sales }
}

async function planned(store: WorkspaceStore, csv: string, choices: Record<string, unknown> = {}) {
  const preview = await previewSalesImport(store, actor, parseSalesImportInput({ csv, ...choices }))
  // Two imports never share a millisecond in real use.
  const run = async () => {
    await new Promise(resolve => setTimeout(resolve, 3))
    return confirmSalesImport(store, actor, parseSalesImportInput({ csv, ...choices, confirm: preview.confirm }))
  }
  return { preview, run }
}

const sale = (itemName: string, quantity: number, revenueCents: number, soldOn: string, more: Partial<SalesRow> = {}): SalesRow => ({
  id: `${itemName}-${soldOn}-${quantity}-${more.locationId ?? ''}`, bakeryId: 'b', itemName, quantity, revenueCents, soldOn, importedAt: now, ...more,
})
const product = (id: string, name: string, priceCents = 300, costCents: number | null = 100) => ({ id, name, priceCents, costCents }) as CatalogItem

function assertReconciles(summary: SalesSummary, name: string) {
  assert.equal(sumQuantity(summary.lines), summary.quantity, `${name}: items`)
  assert.equal(summary.lines.reduce((sum, line) => sum + line.revenueCents, 0), summary.revenueCents, `${name}: sales`)
  assert.equal(summary.lines.reduce((sum, line) => sum + line.rows, 0), summary.rows, `${name}: rows`)
}

const mixed = [
  sale('Bun', 0.1, 30, today), sale('bun ', 0.2, 60, '2026-05-25'), sale('Bun', 4, 1200, '2026-05-24'), sale('Bun', 8, 2400, '2026-05-02'),
  sale('Bun', 16, 4800, '2026-05-01'), sale('Mystery tart', 2, 900, '2026-05-30'), sale('Bun', -1, -300, '2026-05-29'),
  sale(CUSTOM_AMOUNT_SALE, 0, 2000, '2026-05-28', { origin: 'square' }), sale('Bun', 100, 30000, '2026-05-30', { periodStart: '2026-05-20' }),
  sale('Roll', 9, 900, '2026-06-01'),
]

test('rows add up to the headline in every period, with custom amounts and unknown names shown', () => {
  // Two products share a name. Only one of them can be credited, or the rows would add up to more.
  const catalog = [product('bun', 'Bun'), product('bun-2', 'Bun'), product('roll', 'Roll')]
  const summaries = SALES_PERIODS.map(period => summarizeSales(mixed, catalog, salesDates(period, today)))
  summaries.forEach((summary, index) => assertReconciles(summary, SALES_PERIODS[index]))
  const [week, month, all] = summaries
  assert.deepEqual([week.startDate, week.endDate, week.quantity, week.revenueCents], ['2026-05-25', today, 1.3, 2690])
  assert.deepEqual(week.lines.map(({ kind, name, catalogItemId }) => [kind, name, catalogItemId]), [
    ['other', 'Mystery tart', null], ['product', 'Bun', 'bun'], ['custom', CUSTOM_AMOUNT_SALE, null],
  ])
  // The first day counts and the day before it doesn't. A future date is in no recent period.
  assert.deepEqual([month.startDate, month.quantity], ['2026-05-02', 113.3])
  assert.deepEqual([all.startDate, all.endDate, all.quantity, all.rows], ['2026-05-01', '2026-06-01', 138.3, mixed.length])
  // A total for more days than the week is left out and says so. The month covers all of it.
  assert.deepEqual(week.leftOut, { rows: 1, quantity: 100, revenueCents: 30000, from: '2026-05-20', to: '2026-05-30' })
  assert.deepEqual([month.leftOut, all.leftOut], [null, null])
  assert.deepEqual(summarizeSales([], catalog, null), { startDate: '', endDate: '', quantity: 0, revenueCents: 0, rows: 0, lines: [], leftOut: null })
})

test('the last 7 days end today in the bakery’s own time zone', async () => {
  const { bakery: profile } = await bakery(new MemoryWorkspaceStore())
  const rows = [sale('Bun', 1, 300, '2026-05-24'), sale('Bun', 2, 600, '2026-05-25'), sale('Bun', 4, 1200, '2026-05-31'), sale('Bun', 8, 2400, '2026-06-01')]
  // 11:30 pm on May 31 in New York, then half past midnight.
  const at = (instant: string) => buildLocalRecommendations(profile, [], rows, new Date(instant)).sales
  assert.deepEqual([at('2026-06-01T03:30:00Z').endDate, at('2026-06-01T03:30:00Z').quantity], ['2026-05-31', 6])
  assert.deepEqual([at('2026-06-01T04:30:00Z').endDate, at('2026-06-01T04:30:00Z').quantity], ['2026-06-01', 14 - 2])
  assert.equal(dateSpan('2026-12-28', '2027-01-03'), 'Dec 28, 2026 to Jan 3, 2027')
})

test('goals compare sales with sales and orders with orders, and never items with orders', () => {
  const goals = { goals: { weeklyOrders: 15, weeklyRevenueCents: 30000 } }
  const week = summarizeSales(mixed, [], salesDates('7-days', today))
  const order = (preferredDate: string, status: ShopRequest['status']) => ({ preferredDate, status, estimatedSubtotalCents: 1000 }) as ShopRequest
  const without = goalNotes(goals, week, [order('2026-05-24', 'completed'), order(today, 'confirmed')])
  assert.match(without[0], /\$26\.90 in imported sales, toward your goal of \$300\.00 a week/)
  assert.match(without[1], /isn’t compared here/)
  assert.doesNotMatch(without.join(), /1\.3|item/)
  assert.match(goalNotes(goals, week, [order(today, 'completed')])[1], /^1 DoughForge order completed, toward your goal of 15 orders a week/)
  assert.deepEqual(goalNotes({ goals: { weeklyOrders: 0, weeklyRevenueCents: 0 } }, week, []), [])
})

test('what is left after product cost never treats today’s price as what customers paid', () => {
  const line = { kind: 'product' as const, priceCents: 950, costCents: 260 }
  assert.equal(describeLeftAfterCost({ ...line, averagePriceCents: 950 }), '$6.90 left after product cost on each, at your $9.50 price')
  const discounted = describeLeftAfterCost({ ...line, averagePriceCents: 880 })
  assert.match(discounted, /^Sold for \$8\.80 each on average, with \$6\.20 left after product cost\. Your price now is \$9\.50/)
  assert.equal(describeLeftAfterCost({ ...line, costCents: null, averagePriceCents: 950 }), 'No product cost saved')
})

test('the all-time report says which dates each part covers and what has no product cost', async () => {
  const { bakery: profile } = await bakery(new MemoryWorkspaceStore())
  const { covers, profit } = buildLocalBakeryReport(profile, [product('bun', 'Bun')], mixed, [], [], new Date(`${today}T16:00:00Z`))
  assert.deepEqual(covers, { importedSales: { from: '2026-05-01', to: '2026-06-01' }, completedOrders: null, adSpend: null })
  const known = profit.lines.filter(line => line.costCents !== null).reduce((sum, line) => sum + line.revenueCents, 0)
  assert.equal(known + profit.uncostedRevenueCents, profit.itemRevenueCents)
  assert.match(profit.contributionNote, /left after product cost/)
  assert.doesNotMatch(profit.contributionNote, /profit|contribution|margin/i)
})

for (const [name, create] of [['memory', () => new MemoryWorkspaceStore()], ['Mongo', () => new MongoWorkspaceStore(new FakeMongo().db)]] as const) {
  test(`${name}: identical files from two locations both import, and the same file for the same location doesn’t`, async () => {
    const store: WorkspaceStore = create()
    const { bakery: { id }, north, south, locations } = await bakery(store)
    const asked = await planned(store, file)
    assert.deepEqual([asked.preview.ready, asked.preview.location.needed, asked.preview.confirm, asked.preview.toImport.count], [false, true, '', 0])
    await assert.rejects(asked.run(), WorkspaceValidationError)

    assert.equal((await check(store, file, { locationId: north })).sales.length, 3)
    const second = await check(store, file, { locationId: south })
    assert.deepEqual([second.preview.duplicates, second.preview.suspected.count, second.sales.length], [0, 0, 3])
    assert.match(second.preview.notes.join(), /already saved for North\. Check that this is the right file/)
    assert.deepEqual(second.preview.byLocation, [{ name: 'South', count: 3, quantity: 5, revenueCents: 1600 }])
    for (const locationId of [north, south]) {
      const { preview } = await planned(store, file, { locationId })
      assert.deepEqual([preview.duplicates, preview.toImport.count], [3, 0])
    }

    const sales = await store.listSales(id)
    const report = buildSalesReport({ bakery: { goals: { weeklyOrders: 1, weeklyRevenueCents: 1 } }, catalog: [], sales, locations, requests: [], today }, { period: 'all' })
    assert.deepEqual(report.comparison?.places.map(place => [place.name, place.summary.revenueCents]), [['North', 1600], ['South', 1600]])
    assert.equal(report.comparison?.all.revenueCents, 3200)
    const only = buildSalesReport({ bakery: { goals: { weeklyOrders: 1, weeklyRevenueCents: 1 } }, catalog: [], sales, locations, requests: [], today }, { period: 'all', location: south })
    assert.deepEqual([only.summary.quantity, only.comparison?.all.quantity, only.goals], [5, 10, []])
    assertReconciles(only.summary, 'one location')
  })

  test(`${name}: sales with no location warn instead of counting twice, and can be given one`, async () => {
    const store: WorkspaceStore = create()
    const { bakery: { id }, north, south, locations } = await bakery(store)
    // One import from before previews existed, with random IDs, and nothing to say where it was from.
    await store.importSales(id, [
      { itemName: 'Bun', quantity: 2, revenueCents: 650, soldOn: '2026-05-01' }, { itemName: 'Bun', quantity: 2, revenueCents: 650, soldOn: '2026-05-01' },
      { itemName: 'Roll', quantity: 1, revenueCents: 300, soldOn: '2026-05-02' },
    ], now)
    const warned = await planned(store, file, { locationId: north })
    assert.deepEqual([warned.preview.suspected.count, warned.preview.toImport.count], [3, 0])
    assert.match(warned.preview.notes.join(), /saved with no location.*Earlier imports/)
    const before = await store.listSales(id)
    assert.deepEqual(earlierImports(before, locations).map(({ rows, place, placeNames, fixed }) => ({ rows, place, placeNames, fixed })), [
      { rows: 3, place: '', placeNames: ['No location recorded'], fixed: '' },
    ])

    await setSalesImportLocation(store, actor, { importedAt: now, locationId: north })
    const after = await store.listSales(id)
    assert.ok(after.every(row => row.locationId === north))
    // Setting it changes where sales are counted, never how much was sold.
    assert.equal(summarizeSales(after, [], null).revenueCents, summarizeSales(before, [], null).revenueCents)
    assert.equal((await planned(store, file, { locationId: north })).preview.suspected.count, 3)
    assert.equal((await check(store, file, { locationId: south })).sales.length, 3)
  })

  test(`${name}: an import moved to the right location still protects both`, async () => {
    const store: WorkspaceStore = create()
    const { bakery: { id }, north, south } = await bakery(store)
    const [{ importedAt }] = (await check(store, file, { locationId: north })).sales
    await setSalesImportLocation(store, actor, { importedAt, locationId: south })
    assert.equal((await planned(store, file, { locationId: south })).preview.duplicates, 3)
    assert.equal((await check(store, file, { locationId: north })).sales.length, 3)
    assert.equal((await planned(store, file, { locationId: north })).preview.duplicates, 3)
    assert.equal((await store.listSales(id)).length, 6)
    await assert.rejects(setSalesImportLocation(store, actor, { importedAt, locationId: north }), /same file is already saved for that location/)

    // A row imported on purpose despite the warning is still recognised after a move.
    const other = 'item,quantity,revenue,date\nRoll,1,3,2026-05-02\nTart,1,4,2026-05-03'
    const [added] = (await check(store, other, { locationId: north, includeSuspected: true })).sales
    await setSalesImportLocation(store, actor, { importedAt: added.importedAt, locationId: south })
    assert.equal((await planned(store, other, { locationId: south, includeSuspected: true })).preview.toImport.count, 0)
  })
}

test('a location column is matched by name, asked about when unclear, and can leave rows out', async () => {
  const store = new MemoryWorkspaceStore()
  const { north, south } = await bakery(store)
  const csv = 'Location,Item,Quantity,Net Sales,Date\nnorth,Bun,1,3.00,2026-05-01\nSouth St,Bun,1,3.00,2026-05-01\n,Roll,1,3.00,2026-05-01'
  const { preview } = await planned(store, csv)
  assert.deepEqual([preview.ready, preview.location.needed], [false, true])
  assert.deepEqual(preview.location.names, [{ name: 'north', rows: 1, locationId: north }, { name: 'South St', rows: 1, locationId: '' }, { name: '', rows: 1, locationId: '' }])
  const locationNames = [{ name: 'South St', locationId: south }, { name: '', locationId: LEAVE_OUT }]
  const done = await check(store, csv, { locationNames })
  assert.deepEqual(done.sales.map(row => row.locationId), [north, south])
  assert.match(done.preview.rejected.rows[0].reason, /left out rows with no location/)
  // The name in the file isn't kept.
  assert.doesNotMatch(JSON.stringify(await store.listSales(done.sales[0].bakeryId)), /South St/)
  assert.equal((await planned(store, csv, { locationNames })).preview.toImport.count, 0)
  // A file for more than one location can't be moved as one.
  await assert.rejects(setSalesImportLocation(store, actor, { importedAt: done.sales[0].importedAt, locationId: north }), /more than one location/)
})

test('one location is recorded without asking, and older rows count as that location', async () => {
  const store = new MemoryWorkspaceStore()
  const { bakery: { id }, north, locations } = await bakery(store, ['Main'])
  const { preview, sales } = await check(store, file)
  assert.deepEqual([preview.ready, preview.location], [true, { needed: false, choices: [], selected: '', names: [] }])
  assert.ok(sales.every(row => row.locationId === north))
  assert.equal((await planned(store, file)).preview.duplicates, 3)
  const report = buildSalesReport({ bakery: { goals: { weeklyOrders: 1, weeklyRevenueCents: 1 } }, catalog: [], sales: await store.listSales(id), locations, requests: [], today })
  assert.deepEqual([report.places, report.comparison], [[], null])
  // The latest sales are outside the week, so the page can say when they were.
  assert.deepEqual([report.period, report.summary.rows, report.lastSale], ['7-days', 0, '2026-05-02'])
})

test('locations stay inside one bakery, and only owners and managers can set them', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await bakery(store)
  const second = await bakery(store, ['East', 'West'], 'other')
  await assert.rejects(planned(store, file, { locationId: second.north }), /one of your bakery’s locations/)
  const [{ importedAt }] = (await check(store, file, { locationId: first.north })).sales
  await assert.rejects(setSalesImportLocation(store, actor, { importedAt, locationId: second.north }), WorkspaceValidationError)
  const other = { ...actor, userId: 'other' }
  await assert.rejects(setSalesImportLocation(store, other, { importedAt, locationId: second.north }), WorkspaceValidationError)
  await assert.rejects(setSalesImportLocation(store, other, { importedAt, locationId: first.south }, first.bakery.id), WorkspaceForbiddenError)
  // The same moment in another bakery is a different import.
  await store.importSales(second.bakery.id, [{ itemName: 'Bun', quantity: 1, revenueCents: 300, soldOn: '2026-05-01' }], importedAt)
  await setSalesImportLocation(store, actor, { importedAt, locationId: first.south })
  assert.deepEqual((await store.listSales(second.bakery.id)).map(row => row.locationId), [undefined])
  first.membership.role = 'employee'
  await assert.rejects(setSalesImportLocation(store, actor, { importedAt, locationId: first.north }), WorkspaceForbiddenError)
})

test('a backup and restore keeps each sale’s location, and older rows stay without one', async () => {
  const store = new MemoryWorkspaceStore()
  const { bakery: { id, storefront }, north, south, locations } = await bakery(store)
  await store.importSales(id, [{ itemName: 'Pie', quantity: 1, revenueCents: 1200, soldOn: '2026-04-01' }], now)
  await check(store, file, { locationId: north })
  await check(store, file, { locationId: south })
  const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
  await restoreBakeryFromBackup(store, actor, { dryRun: false, confirm: storefront.slug, export: backup })
  const sales = await store.listSales(id)
  assert.deepEqual([north, south, undefined].map(place => sales.filter(row => row.locationId === place).length), [3, 3, 1])
  assert.equal((await planned(store, file, { locationId: south })).preview.duplicates, 3)
  const report = buildSalesReport({ bakery: { goals: { weeklyOrders: 1, weeklyRevenueCents: 1 } }, catalog: [], sales, locations, requests: [], today }, { period: 'all', location: NO_LOCATION })
  assert.deepEqual([report.summary.revenueCents, report.places.map(({ name }) => name)], [1200, ['North', 'South', 'No location recorded']])
})

test('the demo’s headline, rows and two locations agree in every period', async () => {
  const world = await createDemoWorld()
  const { snapshot } = await readDemo(world)
  const { sales } = snapshot.recommendations
  assertReconciles(sales, 'ideas')
  assert.equal(sumQuantity(snapshot.recommendations.items.map(item => ({ quantity: item.salesQuantity }))), sales.quantity)
  for (const period of SALES_PERIODS) {
    const { summary, comparison } = buildSalesReport({ ...snapshot, today: world.today }, { period })
    assertReconciles(summary, period)
    assert.equal(comparison?.places.length, 2)
    assert.equal(sumQuantity(comparison?.places.map(place => place.summary) ?? []), summary.quantity)
    assert.ok(comparison?.places.every(place => place.summary.revenueCents > 0))
  }
})
