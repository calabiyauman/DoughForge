import assert from 'node:assert/strict'
import test from 'node:test'
import { FakeMongo } from '../helpers/FakeMongo'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { buildLocalBakeryReport } from '@/lib/workspace/reporting'
import { buildLocalRecommendations } from '@/lib/workspace/recommendations'
import { parseAmount, parseCsv, readSalesFile } from '@/lib/workspace/salesCsv'
import { parseSalesImportInput } from '@/lib/workspace/salesImport'
import { confirmSalesImport, exportBakeryBackup, importSalesCsv, previewSalesImport, restoreBakeryFromBackup } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { defaultHours, parseSalesCsv } from '@/lib/workspace/validation'

const now = '2026-05-01T00:00:00.000Z'
const actor = { userId: 'owner', name: 'Owner', email: 'owner@example.test' }
const simple = 'item,quantity,revenue,date\nBun,2,6.50,2026-05-01\nBun,2,6.50,2026-05-01\nRoll,1,3,2026-05-02'
const square = [
  'Date,Time,Time Zone,Category,Item,Qty,Price Point Name,SKU,Modifiers Applied,Gross Sales,Discounts,Net Sales,Tax,Transaction ID,Payment ID,Event Type,Location,Token,Customer Name,Customer ID',
  '12/24/2026,09:01:00,Eastern,Bread,"Loaf, seeded",2,Regular,S1,,"$1,014.00",($14.00),"$1,000.00",$0.00,TXN-RAW-1,PAY-RAW-1,Payment,Main,TOK,Ann Private,CUST-RAW-1',
  '12/24/2026,09:01:00,Eastern,Bread,"Loaf, seeded",2,Regular,S1,,"$1,014.00",($14.00),"$1,000.00",$0.00,TXN-RAW-1,PAY-RAW-1,Payment,Main,TOK,Ann Private,CUST-RAW-1',
  '12/24/2026,10:01:00,Eastern,Bread,"Loaf, seeded",1,Regular,S1,,$507.00,$0.00,$507.00,$0.00,TXN-RAW-2,PAY-RAW-2,Refund,Main,TOK,Ann Private,CUST-RAW-1',
].join('\r\n')

async function bakery(store: WorkspaceStore, userId = actor.userId) {
  return (await store.createBakeryWithOwner(userId, {
    name: 'Little Loaves', timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: defaultHours(),
    goals: { weeklyOrders: 15, weeklyRevenueCents: 30000 }, locations: [{ name: 'Main', city: 'Boston', region: 'MA' }],
    voiceSample: '', defaultLeadTimeHours: 24,
  }, now)).bakery
}

async function importFile(store: WorkspaceStore, csv: string, choices: Record<string, unknown> = {}, bakeryId?: string) {
  const preview = await previewSalesImport(store, actor, parseSalesImportInput({ csv, ...choices }), bakeryId)
  const run = () => confirmSalesImport(store, actor, parseSalesImportInput({ csv, ...choices, confirm: preview.confirm }), bakeryId)
  return { preview, run }
}

test('CSV reading handles quotes, embedded separators, BOM and line endings', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, ""y""","two\nlines"\r\n,\n'), [['a', 'b'], ['x, "y"', 'two\nlines'], ['', '']])
  assert.throws(() => parseCsv('a\n"open'), WorkspaceValidationError)
})

test('amounts accept register formats and refuse unclear ones', () => {
  const values: Array<[string, number | null]> = [
    ['$1,234.50', 1234.5], ['($3.25)', -3.25], ['-$3', -3], ['$-3', -3], ['3-', -3], ['0.75', 0.75], ['.5', 0.5], ['1,234,567', null],
    ['1,23', null], ['1.234,50', null], ['(-3)', null], ['12abc', null], ['', null], ['$', null], ['1e3', null],
  ]
  for (const [text, expected] of values) assert.equal(parseAmount(text), expected, text)
})

test('the original four-column format still works and bad files are still refused', () => {
  const rows = parseSalesCsv(simple)
  assert.deepEqual(rows.map(({ itemName, quantity, revenueCents, soldOn }) => [itemName, quantity, revenueCents, soldOn]), [
    ['Bun', 2, 650, '2026-05-01'], ['Bun', 2, 650, '2026-05-01'], ['Roll', 1, 300, '2026-05-02'],
  ])
  for (const csv of ['item,quantity\nBun,1', 'item,quantity,revenue,date', 'item,quantity,revenue,date\nBun,1,3,2026-02-30']) {
    assert.throws(() => parseSalesCsv(csv), WorkspaceValidationError)
  }
})

test('Square-style columns map to net sales, refunds turn negative and personal columns cannot be chosen', () => {
  const file = readSalesFile(square)
  const named = (index: number | null) => index === null ? null : file.columns[index].name
  assert.equal(named(file.mapping.revenue), 'Net Sales')
  assert.equal(named(file.mapping.transaction), 'Transaction ID')
  assert.match(file.notes.join(), /Net Sales/)
  assert.deepEqual(file.sales.map(sale => [sale.itemName, sale.quantity, sale.revenueCents, sale.refund]), [
    ['Loaf, seeded', 2, 100000, false], ['Loaf, seeded', 2, 100000, false], ['Loaf, seeded', -1, -50700, true],
  ])
  assert.deepEqual(file.columns.filter(column => column.personal).map(column => column.name), ['Payment ID', 'Customer Name', 'Customer ID'])
  const customer = file.columns.findIndex(column => column.name === 'Customer Name')
  assert.throws(() => readSalesFile(square, { mapping: { ...file.mapping, item: customer } }), /can’t be imported/)
})

test('ambiguous dates are asked about, never guessed; one clear row settles the file', () => {
  const file = (...dates: string[]) => `item,quantity,revenue,date\n${dates.map(date => `Bun,1,3,${date}`).join('\n')}`
  const unclear = readSalesFile(file('03/04/2026', '05/06/2026'))
  assert.deepEqual([unclear.dateOrder.needed, unclear.sales.length], [true, 0])
  assert.equal(readSalesFile(file('03/04/2026'), { dateOrder: 'dmy' }).sales[0].soldOn, '2026-04-03')
  assert.equal(readSalesFile(file('03/04/2026'), { dateOrder: 'mdy' }).sales[0].soldOn, '2026-03-04')
  assert.deepEqual(readSalesFile(file('03/04/2026', '03/25/2026')).sales.map(sale => sale.soldOn), ['2026-03-04', '2026-03-25'])
  for (const date of ['5/5/2026', '2026-05-05T09:00:00', '"May 5, 2026"', '5 May 2026', '20260505']) {
    assert.equal(readSalesFile(file(date)).sales[0]?.soldOn, '2026-05-05', date)
  }
})

test('a file without dates needs a chosen period, which is never split into days', async () => {
  const store = new MemoryWorkspaceStore()
  await bakery(store)
  const csv = 'Product Mix\n\nMenu Item,Qty Sold,Net Sales\nBun,10.5,$31.50\nTotal,10.5,$31.50'
  const waiting = await importFile(store, csv)
  assert.deepEqual([waiting.preview.ready, waiting.preview.missing, waiting.preview.confirm], [false, ['date'], ''])
  await assert.rejects(waiting.run(), WorkspaceValidationError)
  const { preview, run } = await importFile(store, csv, { period: { start: '2026-04-01', end: '2026-04-30' } })
  assert.deepEqual([preview.accepted, preview.rejected.count, preview.dates], [1, 1, { from: '2026-04-01', to: '2026-04-30' }])
  const { sales } = await run()
  assert.deepEqual([sales[0].quantity, sales[0].periodStart, sales[0].soldOn], [10.5, '2026-04-01', '2026-04-30'])
})

// Made-up layouts. Toast's real headers have not been seen.
test('group, menu and total rows are asked about, never silently counted or dropped', async () => {
  const store = new MemoryWorkspaceStore()
  await bakery(store)
  const period = { start: '2026-04-01', end: '2026-04-01' }
  const csv = ['Item,Quantity,Net Sales', 'Bakery menu,16,$61.00', 'Breads,10,$40.00', 'Loaf,6,$30.00', 'Bun,4,$10.00', 'Cakes,5,$20.00', 'Tart,5,$20.00', 'Total Eclipse Cake,1,$1.00', 'Total,16,$61.00'].join('\n')
  const asked = (await importFile(store, csv, { period })).preview
  assert.deepEqual([asked.ready, asked.possibleTotals.needed, asked.confirm], [false, true, ''])
  assert.deepEqual(asked.possibleTotals.rows.map(row => row.itemName), ['Breads', 'Cakes', 'Total Eclipse Cake'])
  const totals = asked.possibleTotals.rows.filter(row => row.itemName !== 'Total Eclipse Cake').map(row => row.row)
  const { preview } = await importFile(store, csv, { period, skipRows: totals })
  assert.equal(preview.ready, true)
  assert.match(preview.rejected.rows.map(row => row.reason).join(), /marked “Breads” as a total/)
  // Rows the user didn't get asked about can't be dropped by number.
  assert.equal((await importFile(store, csv, { period, skipRows: [4] })).preview.toImport.count, 7)
  const nested = ['Item,Quantity,Net Sales', 'Bakery menu,15,$60.00', 'Breads,10,$40.00', 'Loaf,6,$30.00', 'Bun,4,$10.00', 'Cakes,5,$20.00', 'Tart,5,$20.00'].join('\n')
  const rows = (await importFile(store, nested, { period })).preview.possibleTotals.rows
  assert.deepEqual(rows.map(row => row.itemName), ['Bakery menu', 'Breads', 'Cakes'])
  const { preview: result, run } = await importFile(store, nested, { period, skipRows: rows.map(row => row.row) })
  assert.deepEqual([result.toImport.count, result.toImport.quantity, result.toImport.revenueCents], [3, 15, 6000])
  assert.equal((await run()).sales.length, 3)
  // Dated sales files are not compared by amount, so ordinary sales are not questioned.
  assert.equal(readSalesFile('item,quantity,revenue,date\nBun,2,6,2026-05-01\nBun,1,3,2026-05-01\nBun,1,3,2026-05-01').possibleTotals.rows.length, 0)
})

test('modifier rows and row types wait for a choice, and each kind shows its own total', () => {
  const byModifier = 'Menu Item,Modifier,Qty,Net Sales,Date\nCake,,2,40,2026-04-01\nCake,Candles,2,4,2026-04-01'
  const asked = readSalesFile(byModifier)
  assert.deepEqual([asked.rowGroups.needed, asked.sales.length], [true, 0])
  assert.deepEqual(asked.rowGroups.groups.map(group => [group.label, group.rows, group.revenueCents]), [['Rows without a type', 1, 4000], ['Modifiers and add-ons', 1, 400]])
  assert.deepEqual(readSalesFile(byModifier, { countRows: ['Rows without a type'] }).sales.map(sale => sale.revenueCents), [4000])
  assert.equal(readSalesFile(byModifier, { countRows: ['Rows without a type', 'Modifiers and add-ons'] }).sales.length, 2)
  assert.equal(readSalesFile(byModifier, { countRows: ['Something else'] }).rowGroups.needed, true)
  const byType = 'Item,Item Type,Qty,Net Sales,Date\nBreads,Group,2,6,2026-04-01\nBun,Item,2,6,2026-04-01'
  assert.deepEqual(readSalesFile(byType, { countRows: ['Item'] }).sales.map(sale => sale.itemName), ['Bun'])
  const many = `Item,Item Type,Qty,Net Sales,Date\n${Array.from({ length: 21 }, (_, index) => `Bun,T${index},1,1,2026-04-01`).join('\n')}`
  assert.throws(() => readSalesFile(many), /too many different values/)
})

for (const [name, create] of [
  ['memory', () => new MemoryWorkspaceStore()],
  ['Mongo (fake)', () => new MongoWorkspaceStore(new FakeMongo().db)],
] as const) {
  test(`${name}: nothing is saved before confirming and a repeated or overlapping file adds nothing twice`, async () => {
    const store = create()
    const { id } = await bakery(store)
    const { preview, run } = await importFile(store, square)
    assert.deepEqual([preview.accepted, preview.refunds, preview.toImport.count, preview.toImport.revenueCents], [3, 1, 3, 149300])
    assert.equal((await store.listSales(id)).length, 0)
    assert.equal((await run()).sales.length, 3)
    await assert.rejects(run(), (error: WorkspaceError) => error.status === 409)

    const again = await importFile(store, square)
    assert.deepEqual([again.preview.duplicates, again.preview.toImport.count], [3, 0])
    await assert.rejects(again.run(), WorkspaceValidationError)
    // A longer export with one new transaction adds only that one, even when mapped to gross sales.
    const longer = `${square}\r\n12/25/2026,09:01:00,Eastern,Bread,Roll,1,Regular,S2,,$3.00,$0.00,$3.00,$0.00,TXN-RAW-3,PAY-RAW-3,Payment,Main,TOK,,`
    const mapping = { ...again.preview.mapping, revenue: again.preview.columns.findIndex(column => column.name === 'Gross Sales') }
    const extended = await importFile(store, longer, { mapping })
    assert.deepEqual([extended.preview.duplicates, extended.preview.toImport.count], [3, 1])
    await extended.run()

    const saved = await store.listSales(id)
    assert.equal(saved.length, 4)
    assert.doesNotMatch(JSON.stringify(saved), /RAW|Private|TOK/)
    assert.doesNotMatch(JSON.stringify(again.preview), /RAW|Ann Private/)
  })

  test(`${name}: simultaneous confirmations of the same sales save them once`, async () => {
    const store = create()
    const { id } = await bakery(store)
    for (const [csv, expected] of [[square, 3], [simple, 6]] as const) {
      const { run } = await importFile(store, csv)
      const results = await Promise.allSettled([run(), run(), run()])
      const imported = results.reduce((sum, result) => sum + (result.status === 'fulfilled' ? result.value.sales.length : 0), 0)
      assert.equal(imported, 3)
      assert.equal((await store.listSales(id)).length, expected)
    }
  })

  test(`${name}: files without transaction IDs keep identical sales, and matches from another file are the user's choice`, async () => {
    const store = create()
    const { id } = await bakery(store)
    const first = await importFile(store, simple)
    assert.match(first.preview.notes.join(), /identical sales can be real/)
    assert.equal((await first.run()).sales.length, 3)
    assert.equal((await importFile(store, simple)).preview.duplicates, 3)

    const other = 'item,quantity,revenue,date\nBun,2,6.50,2026-05-01\nTart,1,4,2026-05-03'
    const { preview, run } = await importFile(store, other)
    assert.deepEqual([preview.suspected.count, preview.suspected.included, preview.toImport.count], [1, false, 1])
    assert.equal((await run()).sales.length, 1)
    const chosen = await importFile(store, other, { includeSuspected: true })
    assert.deepEqual([chosen.preview.suspected.count, chosen.preview.toImport.count], [1, 1])
    await chosen.run()
    assert.equal((await importFile(store, other, { includeSuspected: true })).preview.toImport.count, 0)
    assert.equal((await store.listSales(id)).length, 5)
  })
}

test('sales saved before this importer existed are recognised as possible duplicates', async () => {
  const store = new MemoryWorkspaceStore()
  const { id } = await bakery(store)
  await store.importSales(id, [{ itemName: 'Bun', quantity: 2, revenueCents: 650, soldOn: '2026-05-01' }], now)
  const { preview } = await importFile(store, simple)
  assert.deepEqual([preview.suspected.count, preview.toImport.count], [1, 2])
  assert.match(preview.notes.join(), /count those sales twice/)
})

test('imports stay in one bakery, need an owner or manager, and need a matching confirmation', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await bakery(store)
  const second = await bakery(store, 'other')
  const input = parseSalesImportInput({ csv: simple })
  await assert.rejects(previewSalesImport(store, null, input), WorkspaceAuthError)
  await assert.rejects(previewSalesImport(store, actor, input, second.id), WorkspaceForbiddenError)
  const { preview, run } = await importFile(store, simple)
  await assert.rejects(confirmSalesImport(store, actor, input), /Preview this file/)
  const changed = parseSalesImportInput({ csv: `${simple}\nRoll,1,3,2026-05-02`, confirm: preview.confirm })
  await assert.rejects(confirmSalesImport(store, actor, changed), (error: WorkspaceError) => error.status === 409)
  const other = { ...actor, userId: 'other' }
  await assert.rejects(confirmSalesImport(store, other, { ...input, confirm: preview.confirm }), (error: WorkspaceError) => error.status === 409)
  await run()
  assert.equal((await store.listSales(second.id)).length, 0)
  assert.equal((await previewSalesImport(store, other, input)).toImport.count, 3)

  const employee = new MemoryWorkspaceStore()
  const { membership } = await employee.createBakeryWithOwner(actor.userId, {
    name: 'Staff', timezone: 'UTC', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: defaultHours(),
    goals: { weeklyOrders: 1, weeklyRevenueCents: 100 }, locations: [{ name: 'Main', city: '', region: '' }], voiceSample: '', defaultLeadTimeHours: 24,
  }, now)
  membership.role = 'employee'
  await assert.rejects(previewSalesImport(employee, actor, input), WorkspaceForbiddenError)
  await assert.rejects(confirmSalesImport(employee, actor, { ...input, confirm: 'x' }), WorkspaceForbiddenError)
  membership.role = 'manager'
  assert.equal((await previewSalesImport(employee, actor, input)).toImport.count, 3)
  assert.equal(first.id === second.id, false)
})

test('limits and bad choices are refused before anything is read', () => {
  const big = `item,quantity,revenue,date\n${'Bun,1,3,2026-05-01\n'.repeat(10_001)}`
  assert.throws(() => readSalesFile(big), /10,000 rows/)
  assert.throws(() => readSalesFile('x'.repeat(3_000_001)), /3 MB/)
  for (const start of ['PK\u0003\u0004', new TextDecoder().decode(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1]))]) {
    assert.throws(() => readSalesFile(start), /Excel file.*choose CSV/)
  }
  for (const input of [null, {}, { csv: '' }, { csv: 'x', dateOrder: 'guess' }, { csv: 'x', mapping: { item: -1 } }, { csv: 'x', skipRows: ['1'] }, { csv: 'x', countRows: 'all' }, { csv: 'x', period: { start: '2026-05-02', end: '2026-05-01' } }]) {
    assert.throws(() => parseSalesImportInput(input), WorkspaceValidationError)
  }
})

test('reports net out refunds and part quantities, and longer totals stay out of 7-day figures', async () => {
  const store = new MemoryWorkspaceStore()
  const profile = await bakery(store)
  const item = await store.createCatalogItem(profile.id, {
    name: 'Bun', description: '', priceCents: 300, costCents: 101, photoUrl: '', photoId: '', dailyCapacity: 10, leadTimeHours: 1, locationCapacities: {}, listedOnShop: false,
  }, now)
  const sale = (quantity: number, revenueCents: number, periodStart?: string) => ({
    itemName: 'Bun', quantity, revenueCents, soldOn: '2026-05-07', ...(periodStart && { periodStart }),
  })
  await store.importSales(profile.id, [sale(0.1, 30), sale(0.2, 60), sale(2.5, 750), sale(-1, -300), sale(100, 30000, '2026-04-01')], now)
  const sales = await store.listSales(profile.id)
  const at = new Date('2026-05-07T16:00:00.000Z')
  const recommendations = buildLocalRecommendations(profile, [item], sales, at)
  assert.equal(recommendations.lastSevenDaysQuantity, 1.8)
  assert.equal(recommendations.lastSevenDaysRevenueCents, 540)
  assert.match(recommendations.unavailable.join(), /more than the last 7 days/)

  const report = (rows: typeof sales) => buildLocalBakeryReport(profile, [item], rows, [], [], at)
  const net = report(sales.filter(row => !row.periodStart))
  assert.equal(net.profit.itemRevenueCents, 540)
  assert.ok(Number.isInteger(net.profit.contributionCents))
  assert.notEqual(report(sales.filter(row => row.quantity < 0)).profit.contributionCents, null)
})

test('exported sales keep their duplicate protection after a restore', async () => {
  const store = new MemoryWorkspaceStore()
  const { storefront } = await bakery(store)
  await (await importFile(store, simple)).run()
  const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
  await restoreBakeryFromBackup(store, actor, { dryRun: false, confirm: storefront.slug, export: backup })
  assert.equal((await importFile(store, simple)).preview.duplicates, 3)
  assert.equal((await importSalesCsv(store, actor, parseSalesCsv(simple))).length, 0)
})
