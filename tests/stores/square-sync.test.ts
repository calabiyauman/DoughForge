import assert from 'node:assert/strict'
import test from 'node:test'
import { setRole } from '../helpers/assistantFixture'
import { connectionFixture } from '../helpers/connectionFixture'
import { customAmount, location, returned, squareOrder } from '../helpers/FakeSquare'
import { disconnect } from '@/lib/connections/service'
import { confirmSquareSync, parseSyncInput, previewSquareSync, squareLocations } from '@/lib/connections/squareSync'
import type { ConnectionAudit } from '@/lib/connections/types'
import { WorkspaceError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { buildLocalRecommendations } from '@/lib/workspace/recommendations'
import { parseSalesImportInput } from '@/lib/workspace/salesImport'
import { confirmSalesImport, exportBakeryBackup, previewSalesImport, restoreBakeryFromBackup } from '@/lib/workspace/service'

const code = (value: string) => (error: unknown) => error instanceof WorkspaceError && error.code === value

async function connected() {
  const fixture = await connectionFixture()
  const bakery = await fixture.open()
  await bakery.connect()
  const { workspace, connections, square } = fixture
  const { actor, bakeryId, locations } = bakery
  const shop = square.merchants['M-ONE']
  const input = (changes: Record<string, unknown> = {}) => parseSyncInput({
    from: '2026-03-01', to: '2026-03-07', locations: [{ externalId: 'L1', locationId: locations[0].id }], ...changes,
  })
  const preview = (changes = {}) => previewSquareSync(workspace, connections, actor, input(changes), bakeryId)
  const save = (confirm: string, changes = {}) => confirmSquareSync(workspace, connections, actor, input({ confirm, ...changes }), bakeryId)
  const sync = async (changes = {}) => save((await preview(changes)).confirm, changes)
  const csv = (text: string, place = 0) => parseSalesImportInput({ csv: text, locationId: locations[place].id })
  return { ...fixture, ...bakery, shop, input, preview, save, sync, csv, saved: () => workspace.listSales(bakeryId) }
}

test('completed orders are read page by page and saved once', async () => {
  const { shop, preview, save, sync, saved, live, mongo, square } = await connected()
  shop.orders.L1 = [1, 2, 3, 4, 5].map(day => squareOrder(`O${day}`, `2026-03-0${day}T15:00:00Z`, [{ quantity: String(day) }, { name: 'Bun', gross: 250 }]))
  assert.equal(square.pageSize, 2)
  const shown = await preview()
  assert.deepEqual([shown.toImport, shown.totals, shown.duplicates], [{ count: 10, quantity: 20, revenueCents: 5750 }, { quantity: 20, revenueCents: 5750 }, 0])
  assert.deepEqual(shown.locations, [{ name: 'Shop L1', lines: 10, revenueCents: 5750 }])
  assert.equal((await saved()).length, 0)
  assert.deepEqual(await save(shown.confirm), { added: 10, skipped: 0 })
  // The same days again, and wider days, add nothing twice.
  const again = await preview({ to: '2026-03-10' })
  assert.deepEqual([again.toImport.count, again.duplicates, again.overlap], [0, 10, 0])
  await assert.rejects(save(again.confirm, { to: '2026-03-10' }), WorkspaceValidationError)
  shop.orders.L1.push(squareOrder('O6', '2026-03-06T15:00:00Z'))
  assert.deepEqual(await sync(), { added: 1, skipped: 10 })
  assert.equal((await saved()).length, 11)
  assert.deepEqual([(await live())!.lastSync?.added, (await live())!.locations.length], [1, 1])
  const audits = (mongo.collection('connectionAudit').docs as unknown as ConnectionAudit[]).filter(row => row.action === 'sync')
  assert.deepEqual(audits.map(row => [row.outcome, row.userId, row.detail]), [
    ['done', 'owner', { from: '2026-03-01', to: '2026-03-07', added: 10, skipped: 0 }], ['done', 'owner', { from: '2026-03-01', to: '2026-03-07', added: 1, skipped: 10 }],
  ])
  assert.doesNotMatch(JSON.stringify(await saved()), /O1|line-1/)
})

test('refunds and exchanges count once, on their own day, even when the sale was before the period', async () => {
  const { shop, preview, sync, saved } = await connected()
  shop.orders.L1 = [
    squareOrder('OLD', '2026-02-10T15:00:00Z', [{ quantity: '2', gross: 1800 }]),
    squareOrder('A', '2026-03-02T15:00:00Z', [{ quantity: '3', gross: 2700, discount: 270, tax: 200 }, { quantity: '0.25', gross: 0 }]),
    squareOrder('A-REFUND', '2026-03-03T15:00:00Z', [], returned('A-REFUND', [{ gross: 900, discount: 90, tax: 67 }], 'A')),
    squareOrder('SWAP', '2026-03-04T15:00:00Z', [{ name: 'Bun', gross: 400 }], returned('SWAP', [{ quantity: '2', gross: 1800 }], 'OLD')),
  ]
  const shown = await preview()
  assert.deepEqual([shown.refunds, shown.totals, shown.locations[0].lines], [2, { quantity: 1.25, revenueCents: 220 }, 5])
  await sync()
  const rows = (await saved()).map(row => `${row.soldOn} ${row.itemName} ${row.quantity} ${row.revenueCents}`).sort()
  assert.deepEqual(rows, ['2026-03-02 Sourdough 0.25 0', '2026-03-02 Sourdough 3 2430', '2026-03-03 Sourdough -1 -810', '2026-03-04 Bun 1 400', '2026-03-04 Sourdough -2 -1800'])
  // Adding the earlier month brings in the sale and leaves its refund alone.
  assert.deepEqual(await sync({ from: '2026-02-10', to: '2026-03-07' }), { added: 1, skipped: 5 })
  assert.equal((await saved()).filter(row => row.itemName === 'Sourdough').reduce((sum, row) => sum + row.revenueCents, 0), 1800 + 2430 - 810 - 1800)
})

test('custom amounts are shown apart and credited to no product; the rest that is left out is counted', async () => {
  const { shop, preview, sync, saved, bakery } = await connected()
  shop.orders.L1 = [
    squareOrder('A', '2026-03-02T15:00:00Z', [
      { gross: 2000, raw: { ...customAmount, name: 'PERSONAL typed name' } }, {}, { currency: 'CAD' }, { name: ' ' }, { name: 'x'.repeat(161) }, { gross: 2500, raw: { item_type: 'GIFT_CARD' } },
    ]),
    squareOrder('B', '2026-03-03T15:00:00Z', [], returned('B', [{ gross: 539, raw: customAmount }], 'A')),
    squareOrder('C', '2026-03-03T16:00:00Z', [], { refunds: [{ id: 'R1' }] }),
    squareOrder('OUTSIDE', '2026-03-09T16:00:00Z', [], { refunds: [{ id: 'R2' }] }),
  ]
  const shown = await preview()
  assert.deepEqual(shown.customAmounts, { sales: { count: 1, revenueCents: 2000 }, refunds: { count: 1, revenueCents: -539 } })
  assert.deepEqual(shown.leftOut, { giftCards: 1, otherCurrency: 1, unnamed: 2, refundsWithoutDetails: 1 })
  assert.deepEqual(shown.totals, { quantity: 1, revenueCents: 2361 })
  await sync()
  const rows = await saved()
  assert.deepEqual(rows.map(row => [row.itemName, row.quantity, row.revenueCents]).sort(), [['Custom amount (no item)', 0, 2000], ['Custom amount refund (no item)', 0, -539], ['Sourdough', 1, 900]])
  const local = buildLocalRecommendations(bakery, [], rows, new Date('2026-03-04T17:00:00Z'))
  assert.deepEqual([local.items.map(({ name }) => name), local.sales.revenueCents], [['Sourdough'], 2361])
})

test('no customer, recipient, note or payment detail is saved, shown or logged', async () => {
  const { shop, preview, sync, mongo } = await connected()
  shop.orders.L1 = [squareOrder('A', '2026-03-02T15:00:00Z', [{ raw: { ...customAmount, name: 'PERSONAL typed name' } }, {}], returned('A', [{}]))]
  assert.match(JSON.stringify(shop), /PERSONAL/)
  const logged: unknown[] = []
  const original = console.error
  console.error = (...values: unknown[]) => { logged.push(values) }
  try {
    const shown = await preview()
    await sync()
    shop.orders.L1.push(squareOrder('BAD', '2026-03-02T15:00:00Z', [{ raw: { quantity: 'PERSONAL text' } }]))
    await assert.rejects(preview(), (error: Error) => code('connection_unexpected')(error) && /order line quantity/.test(error.message) && !/PERSONAL/.test(error.message))
    const everything = ['sales', 'bakeryConnections', 'connectionAudit', 'connectionAccounts'].map(name => mongo.collection(name).docs)
    assert.doesNotMatch(JSON.stringify([shown, everything, logged]), /PERSONAL|SECRET/)
    assert.equal(logged.length, 1)
  } finally {
    console.error = original
  }
})

test('a problem on any page saves nothing, and only ended access asks for a reconnect', async () => {
  const { shop, preview, save, saved, square, view } = await connected()
  shop.orders.L1 = [1, 2, 3, 4, 5].map(day => squareOrder(`O${day}`, `2026-03-0${day}T15:00:00Z`))
  const { confirm } = await preview()
  // The locations and the first two pages answer as normal. The third page does not.
  const thirdPage = async (expected: string, ...replies: Response[]) => {
    square.next.push(null, null, null, ...replies)
    await assert.rejects(save(confirm), code(expected), expected)
    assert.deepEqual([square.next.length, (await saved()).length], [0, 0])
  }
  await thirdPage('connection_unanswered', Response.json({}, { status: 500 }))
  await thirdPage('connection_busy', ...[1, 2, 3].map(() => Response.json({}, { status: 429 })))
  await thirdPage('connection_unexpected', Response.json({ orders: [{}] }))
  assert.equal((await view()).state, 'connected')
  await thirdPage('connection_needs_reconnecting', Response.json({}, { status: 401 }))
  assert.equal((await view()).state, 'needs-reconnecting')
})

test('syncing again is safe: late orders, repeated pages and a corrected time zone', async () => {
  const { shop, preview, sync, saved, square, connections } = await connected()
  // 11:30 pm in New York on March 2, which is 8:30 pm in Los Angeles and half past midnight in Halifax.
  shop.orders.L1 = [squareOrder('LATE-NIGHT', '2026-03-03T04:30:00Z'), squareOrder('NOON', '2026-03-04T17:00:00Z')]
  assert.deepEqual(await sync(), { added: 2, skipped: 0 })
  for (const timezone of ['America/Halifax', 'America/Los_Angeles']) {
    shop.locations = [location('L1', { timezone })]
    assert.deepEqual([(await preview()).toImport.count, (await preview()).duplicates], [0, 2], timezone)
  }
  shop.locations = [location('L1')]
  // An offline order that reaches Square days later is picked up on its own.
  shop.orders.L1.push(squareOrder('OFFLINE', '2026-03-02T18:00:00Z', [{ quantity: '4', gross: 3600 }], { created_at: '2026-03-05T18:00:00Z' }))
  assert.deepEqual(await sync(), { added: 1, skipped: 2 })
  const reads = square.service
  const pages = [[squareOrder('P1', '2026-03-06T15:00:00Z')], [squareOrder('P1', '2026-03-06T15:00:00Z'), squareOrder('P2', '2026-03-06T16:00:00Z')]]
  let page = 0
  connections.providers.square = { ...reads, completedOrders: async (token, query) => {
    shop.orders.L1 = pages[page++ % 2]
    const { orders } = await reads.completedOrders(token, { ...query, cursor: undefined })
    return { orders, ...(page % 2 && { cursor: `next-${page}` }) }
  } }
  assert.equal((await preview()).totals.quantity, 2)
  assert.equal((await saved()).length, 3)
})

test('sales are dated by the clock at the Square location, across zones and a clock change', async () => {
  const { shop, preview, sync, saved, locations } = await connected()
  shop.locations = [location('L1'), location('L2', { timezone: 'Pacific/Auckland' })]
  shop.orders = {
    // 11:30 pm on March 7 and 12:30 am on March 8 in New York, then either side of the clock change that day.
    L1: ['2026-03-08T04:30:00Z', '2026-03-08T05:30:00Z', '2026-03-08T06:59:00Z', '2026-03-09T03:59:00Z', '2026-03-09T04:00:00Z'].map((at, index) => squareOrder(`N${index}`, at, [{ gross: 10 ** index }])),
    // March 8 in Auckland starts at 11:00 UTC on March 7.
    L2: ['2026-03-07T10:59:00Z', '2026-03-07T11:00:00Z', '2026-03-08T10:59:00Z', '2026-03-08T11:00:00Z'].map((at, index) => squareOrder(`Z${index}`, at, [{ gross: 10 ** index }])),
  }
  const both = { from: '2026-03-08', to: '2026-03-08', locations: ['L1', 'L2'].map(externalId => ({ externalId, locationId: locations[0].id })) }
  // Each order has its own digit, so the totals show exactly which ones were counted.
  assert.deepEqual((await preview(both)).locations.map(({ revenueCents }) => revenueCents), [1110, 110])
  await sync(both)
  assert.ok((await saved()).every(row => row.soldOn === '2026-03-08'))
})

test('a CSV and a sync of the same sales: equal IDs match, anything else warns and needs a yes', async () => {
  const { shop, preview, save, workspace, actor, bakeryId, csv, saved, sync } = await connected()
  shop.orders.L1 = [squareOrder('O1', '2026-03-02T15:00:00Z', [{ quantity: '2', gross: 1800 }]), squareOrder('O2', '2026-03-03T15:00:00Z')]
  const header = 'Date,Item,Qty,Net Sales,Transaction ID,Line ID\n'
  const importCsv = async (text: string) => {
    const file = csv(text)
    const { confirm } = await previewSalesImport(workspace, actor, file, bakeryId)
    return confirmSalesImport(workspace, actor, { ...file, confirm }, bakeryId)
  }
  await importCsv(`${header}2026-03-02,Sourdough,2,18.00,O1,O1-line-1\n`)
  const matched = await preview()
  assert.deepEqual([matched.duplicates, matched.overlap, matched.toImport.count], [1, 0, 1])
  // The same sale under a payment ID cannot be recognised.
  await importCsv(`${header}2026-03-03,Sourdough,1,9.00,PAYMENT-7,1\n`)
  const warned = await preview()
  assert.deepEqual([warned.overlap, warned.toImport.count], [1, 1])
  await assert.rejects(save(warned.confirm), /already have sales from another import/)
  assert.equal((await saved()).length, 2)
  assert.deepEqual(await save(warned.confirm, { acceptOverlap: true }), { added: 1, skipped: 1 })
  // The other way round: a file for days Square already covers.
  shop.orders.L1.push(squareOrder('O5', '2026-03-05T15:00:00Z'))
  await sync({ from: '2026-03-05', to: '2026-03-05' })
  const { notes } = await previewSalesImport(workspace, actor, csv(`${header}2026-03-05,Loaf by another name,1,9.00,PAYMENT-9,1\n`), bakeryId)
  assert.ok(notes.some(note => /already synced from Square/.test(note)))
})

test('synced sales keep the location chosen for them, and another location’s file is not an overlap', async () => {
  const { shop, preview, sync, saved, workspace, actor, bakeryId, csv, locations } = await connected()
  shop.locations = [location('L1'), location('L2')]
  shop.orders = { L1: [squareOrder('O1', '2026-03-02T15:00:00Z')], L2: [squareOrder('O2', '2026-03-02T15:00:00Z')] }
  const [first, second] = locations.map(({ id }) => id)
  const both = { locations: [{ externalId: 'L1', locationId: first }, { externalId: 'L2', locationId: second }] }
  assert.deepEqual(await sync(both), { added: 2, skipped: 0 })
  assert.deepEqual((await saved()).map(row => row.locationId).sort(), [first, second].sort())
  // Mapping L1 differently later doesn't make its orders new.
  const moved = await preview({ locations: [{ externalId: 'L1', locationId: second }] })
  assert.deepEqual([moved.duplicates, moved.toImport.count], [1, 0])

  const file = csv('item,quantity,revenue,date\nRye,1,8,2026-03-04', 1)
  const { confirm } = await previewSalesImport(workspace, actor, file, bakeryId)
  await confirmSalesImport(workspace, actor, { ...file, confirm }, bakeryId)
  assert.equal((await preview()).overlap, 0)
  assert.equal((await preview(both)).overlap, 1)
  const backup = await exportBakeryBackup(workspace, actor, bakeryId)
  assert.ok(backup.sales.every(row => row.locationId))
})

test('synced sales keep their origin through a backup, so they still match', async () => {
  const { shop, sync, preview, connect, workspace, actor, bakery, bakeryId } = await connected()
  shop.orders.L1 = [squareOrder('O1', '2026-03-02T15:00:00Z')]
  await sync()
  const backup = await exportBakeryBackup(workspace, actor, bakeryId)
  await restoreBakeryFromBackup(workspace, actor, { confirm: bakery.storefront.slug, dryRun: false, export: JSON.parse(JSON.stringify(backup)) }, bakeryId)
  await assert.rejects(preview(), WorkspaceNotFoundError)
  await connect()
  assert.deepEqual([(await preview()).duplicates, (await preview()).overlap], [1, 0])
})

test('nothing is saved after a change, a disconnect or a lost role', async () => {
  const { shop, preview, save, saved, workspace, connections, actor, bakeryId, membership, connect } = await connected()
  shop.orders.L1 = [squareOrder('O1', '2026-03-02T15:00:00Z')]
  const { confirm } = await preview()
  await assert.rejects(save(''), code('sales_preview_changed'))
  shop.orders.L1.push(squareOrder('O2', '2026-03-02T16:00:00Z'))
  await assert.rejects(save(confirm), code('sales_preview_changed'))
  const latest = await preview()
  await setRole(workspace, membership, 'employee')
  await assert.rejects(save(latest.confirm), WorkspaceForbiddenError)
  await assert.rejects(squareLocations(workspace, connections, actor, bakeryId), WorkspaceForbiddenError)
  await setRole(workspace, membership, 'owner')
  await disconnect(workspace, connections, actor, 'square', { bakeryId })
  await assert.rejects(save(latest.confirm), WorkspaceNotFoundError)
  await connect()
  await assert.rejects(save(latest.confirm), code('sales_preview_changed'))
  assert.equal((await saved()).length, 0)
  await setRole(workspace, membership, 'manager')
  assert.deepEqual(await save((await preview()).confirm), { added: 2, skipped: 0 })
})

test('locations and periods that cannot be handled are refused with a reason', async () => {
  const { shop, preview, input, workspace, connections, actor, bakeryId, locations, square } = await connected()
  shop.locations = [location('L1'), location('L2', { currency: 'JPY' }), location('L3', { timezone: 'Nowhere/Town' }), location('L4', { timezone: '' })]
  const listed = await squareLocations(workspace, connections, actor, bakeryId)
  assert.deepEqual(listed.map(({ problem }) => !!problem), [false, true, true, true])
  const at = (externalId: string, locationId = locations[0].id) => ({ locations: [{ externalId, locationId }] })
  for (const externalId of ['L2', 'L3', 'L4', 'gone']) await assert.rejects(preview(at(externalId)), WorkspaceValidationError, externalId)
  await assert.rejects(preview(at('L1', 'another-bakery-location')), WorkspaceValidationError)
  await assert.rejects(preview({ from: '2999-01-01', to: '2999-01-02' }), WorkspaceValidationError)
  for (const changes of [{ from: '2026-02-30' }, { from: '2026-03-08' }, { from: '2026-02-01' }, { locations: [] }, { locations: [{ externalId: 'L1' }] }, { locations: [...input().locations, ...input().locations] }]) {
    assert.throws(() => input(changes), WorkspaceValidationError, JSON.stringify(changes))
  }
  connections.providers.square = { ...square.service, completedOrders: async () => ({ orders: [], cursor: 'same' }) }
  await assert.rejects(preview(), code('connection_unanswered'))
})
