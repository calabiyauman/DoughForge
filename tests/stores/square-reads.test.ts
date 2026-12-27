import assert from 'node:assert/strict'
import test from 'node:test'
import { customAmount, FakeSquare, location, returned, sandbox, squareOrder } from '../helpers/FakeSquare'
import { squareReads } from '@/lib/connections/squareReads'
import { ProviderError, type ProviderErrorKind } from '@/lib/connections/types'

const range = { locationId: 'L1', startAt: '2026-03-01T00:00:00.000Z', endAt: '2026-03-31T00:00:00.000Z' }
const at = '2026-03-02T15:00:00.000Z'
const usd = (amount: unknown, currency: unknown = 'USD') => ({ amount, currency })

function setUp(...orders: unknown[]) {
  const square = new FakeSquare()
  square.access.set('TOKEN', 'M-ONE')
  square.merchants['M-ONE'].orders.L1 = orders as Array<Record<string, unknown>>
  square.pageSize = 100
  return { square, reads: square.service, read: async (changes = {}) => square.service.completedOrders('TOKEN', { ...range, ...changes }) }
}

function fails(kind: ProviderErrorKind, part?: string | RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof ProviderError, String(error))
    assert.equal(error.kind, kind)
    if (part) assert.match(error.part, new RegExp(part))
    assert.doesNotMatch(JSON.stringify([error, error.message, error.stack, (error as { cause?: unknown }).cause]), /SECRET|PERSONAL|TOKEN/)
    return true
  }
}

test('each call uses the documented address, version, access and query', async () => {
  const { square, reads, read } = setUp(squareOrder('A', at))
  assert.deepEqual(await reads.account('TOKEN'), { id: 'M-ONE', name: 'Corner Bakery LLC' })
  assert.deepEqual(await reads.locations('TOKEN'), [{ id: 'L1', name: 'Shop L1', timezone: 'America/New_York', currency: 'USD' }])
  assert.deepEqual(await reads.grantedScopes('TOKEN'), ['MERCHANT_PROFILE_READ', 'ORDERS_READ'])
  await read()
  assert.deepEqual(square.requests.map(({ path }) => path), ['/v2/merchants/me', '/v2/locations', '/oauth2/token/status', '/v2/orders/search'])
  assert.ok(square.requests.every(({ headers }) => headers.Authorization === 'Bearer TOKEN' && headers['Square-Version'] === '2026-12-16'))
  assert.deepEqual(square.requests.at(-1)!.body, {
    location_ids: ['L1'], limit: 500, return_entries: false,
    query: {
      filter: { date_time_filter: { closed_at: { start_at: range.startAt, end_at: range.endAt } }, state_filter: { states: ['COMPLETED'] } },
      sort: { sort_field: 'CLOSED_AT', sort_order: 'ASC' },
    },
  })
  const hosts: string[] = []
  const live = squareReads({ environment: 'production' }, (async (url: string) => { hosts.push(new URL(url).hostname); return Response.json({}) }) as unknown as typeof fetch)
  assert.deepEqual([await live.locations('TOKEN'), hosts], [[], ['connect.squareup.com']])
})

test('net sales leave out discounts, tax, tips and service charges, and only the needed fields come through', async () => {
  const { read } = setUp(squareOrder('A', at, [
    { quantity: '3', gross: 2700, discount: 300, tax: 213, raw: { total_service_charge_money: usd(100), total_money: usd(2713) } },
    { name: 'Rye by weight', quantity: '1.25000', gross: 1125 },
    { name: 'Given away', gross: 500, discount: 500 },
  ]))
  const { orders } = await read()
  const common = { kind: 'sale', type: 'item', currency: 'USD' }
  assert.deepEqual(orders, [{
    id: 'A', closedAt: at, refundWithoutDetails: false, lines: [
      { ...common, id: 'A-line-1', name: 'Sourdough', quantity: 3, netMinor: 2400 }, { ...common, id: 'A-line-2', name: 'Rye by weight', quantity: 1.25, netMinor: 1125 },
      { ...common, id: 'A-line-3', name: 'Given away', quantity: 1, netMinor: 0 },
    ],
  }])
})

test('returns: exchanges, tax inside the price, custom amounts and refunds with no lines', async () => {
  const inclusive = { gross: 1000, tax: 80, raw: { total_money: usd(1000) } }
  const { read } = setUp(
    squareOrder('A-exchange', at, [{ name: 'Bun', gross: 400 }], returned('A', [{ gross: 900, discount: 100, tax: 64 }], 'OLD')),
    squareOrder('B-included-tax', at, [], returned('B', [inclusive, { ...inclusive, raw: { total_money: usd(1050), total_service_charge_money: usd(50) } }])),
    squareOrder('C-custom', at, [], returned('C', [{ gross: 539, raw: customAmount }], 'OLD')),
    squareOrder('D-tip-only', at, [], { returns: [{ uid: 'r', return_tips: [{}] }], refunds: [{ id: 'R1' }] }),
    squareOrder('E-gift-card', at, [{ name: 'Gift card', gross: 2500, raw: { item_type: 'GIFT_CARD' } }]),
  )
  const seen = (await read()).orders.map(({ lines, refundWithoutDetails }) => [refundWithoutDetails, ...lines.map(({ kind, type, name, netMinor }) => [kind, type, name, netMinor])])
  assert.deepEqual(seen, [
    [false, ['sale', 'item', 'Bun', 400], ['refund', 'item', 'Sourdough', 800]],
    [false, ['refund', 'item', 'Sourdough', 920], ['refund', 'item', 'Sourdough', 920]],
    [false, ['refund', 'custom-amount', '', 539]],
    [true],
    [false, ['sale', 'gift-card', 'Gift card', 2500]],
  ])
})

test('anything outside the documented shape stops the read and names only the field', async () => {
  const line = (raw: Record<string, unknown>) => squareOrder('A', at, [{ raw }])
  for (const [order, part] of [
    ['text', 'order'], [squareOrder('A', at, [{}], { state: 'OPEN' }), 'state'], [squareOrder('A', at, [{}], { location_id: 'L2' }), 'location'],
    [squareOrder('A', at, [{}], { id: 7 }), 'order ID'], [squareOrder('A', 'yesterday'), 'completion time'], [squareOrder('A', at, [{}], { closed_at: null }), 'completion time'],
    [squareOrder('A', at, [{}], { line_items: {} }), 'order lines'], [squareOrder('A', at, [], { returns: {} }), 'returns'], [squareOrder('A', at, [], { returns: [{ return_line_items: 'x' }] }), 'returned lines'],
    [line({ uid: '' }), 'line ID'], [line({ item_type: 'SOMETHING_NEW' }), 'line type'], [line({ item_type: undefined }), 'line type'], [line({ name: 4 }), 'item name'],
    ...['', '-1', '1e3', 'two', 2, null, '1234567890.123'].map(quantity => [line({ quantity }), 'quantity']),
    ...[undefined, usd(10.5), usd('900'), usd(-900), usd(900, 'usd'), usd(900, null), usd(2 ** 60)].map(money => [line({ gross_sales_money: money }), 'gross sales']),
    [line({ total_discount_money: undefined }), 'discount'], [line({ total_tax_money: undefined }), 'tax'], [line({ total_money: undefined }), 'line total'],
    [line({ total_discount_money: usd(0, 'CAD') }), 'currency'], [line({ total_discount_money: usd(901) }), 'net amount'],
    [squareOrder('A', at, [], returned('A', [{ raw: { gross_return_money: undefined } }])), 'gross return'],
  ] as Array<[unknown, string]>) {
    const { square, read } = setUp()
    const sent = [squareOrder('GOOD', at), order].map(entry => typeof entry === 'object' ? { location_id: 'L1', ...entry } : entry)
    square.next.push(Response.json({ orders: sent.slice(0, 1) }), Response.json({ orders: sent }))
    assert.equal((await read()).orders.length, 1)
    await assert.rejects(read(), fails('unexpected', part), JSON.stringify(order))
  }
  const { square, reads } = setUp()
  square.merchants['M-ONE'].locations = [location('L1', { timezone: undefined, currency: undefined, name: undefined })]
  assert.deepEqual(await reads.locations('TOKEN'), [{ id: 'L1', name: 'Unnamed location', timezone: '', currency: '' }])
  square.merchants['M-ONE'].locations = [location('', {})]
  await assert.rejects(reads.locations('TOKEN'), fails('unexpected', 'location ID'))
  square.merchants['M-ONE'].name = ' '
  await assert.rejects(reads.account('TOKEN'), fails('unexpected', 'business name'))
})

test('errors: ended access, outages, bad replies and rate limits are told apart', async () => {
  const { square, reads, read } = setUp()
  const secret = { errors: [{ detail: 'SECRET' }] }
  for (const [reply, kind] of [
    [Response.json(secret, { status: 401 }), 'rejected'], [Response.json(secret, { status: 403 }), 'rejected'], [Response.json(secret, { status: 400 }), 'unexpected'],
    [Response.json(secret, { status: 500 }), 'unavailable'], [new Response('SECRET page', { status: 503 }), 'unavailable'], [new Response('SECRET page'), 'unexpected'],
    [Response.json(secret), 'unexpected'], [Response.json(null), 'unexpected'], [Response.json({ orders: {} }), 'unexpected'], [Response.json({ orders: [], cursor: 5 }), 'unexpected'],
  ] as const) {
    square.next.push(reply)
    await assert.rejects(read(), fails(kind))
  }
  await assert.rejects(reads.locations('ENDED'), fails('rejected'))
  await assert.rejects(squareReads(sandbox, async () => { throw new Error('SECRET request') }).locations('TOKEN'), fails('unavailable'))
  const slow = (after?: string) => Response.json(secret, { status: 429, headers: after ? { 'Retry-After': after } : {} })
  square.next.push(slow(), slow('3'))
  assert.deepEqual(await read(), { orders: [] })
  square.next.push(slow('9999'), slow('soon'), slow())
  await assert.rejects(read(), fails('limited'))
  assert.deepEqual(square.waits, [1000, 3000, 5000, 2000])
})
