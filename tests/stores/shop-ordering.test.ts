import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { SAMPLE_PILOT_FIXTURE } from '@/lib/workspace/pilotFixture'
import { addCatalogItem, completeOnboarding, createPublicShopRequest, getPublicShopAvailability, getPublicStorefront, recordInvoiceDeposit, updateStorefrontSettings } from '@/lib/workspace/service'
import { parseShopRequestInput } from '@/lib/workspace/validation'
import { changePublicPickupWindow, emailOrderLink, orderStatusPath } from '@/lib/payments/orderStatus'
import { MemoryEmailLog } from '@/lib/orderEmail/log'
import { sendAutomaticOrderConfirmation, sendAutomaticPickupReminder, type OrderEmails } from '@/lib/orderEmail/service'
import { duePickupReminder } from '@/lib/orderEmail/reminders'
import { DEMO_SHOP_STOREFRONT } from '@/lib/workspace/demoShop'
import { createSampleBakery } from '@/lib/demo/sample'
import { shopMetadata } from '@/lib/workspace/shopMetadata'
import { shopConsentKey, trackShopEvent } from '@/lib/workspace/shopEvents'
import { shopOrderSummary } from '@/lib/workspace/shopSummary'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { FakeMongo } from '../helpers/FakeMongo'

const actor: WorkspaceActor = { userId: 'shop-owner', name: 'Owner', email: 'owner@example.test' }
const keys = { secret: '0123456789abcdef0123456789abcdef', origin: 'https://shop.example' }
const later = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)

for (const [name, create] of [
  ['memory', () => new MemoryWorkspaceStore()],
  ['Mongo (fake transaction)', () => new MongoWorkspaceStore(new FakeMongo().db)],
] as const) {
  test(name + ': fixed pickup orders reserve capacity atomically and carry an unpaid invoice', async () => {
    const store = create()
    const { bakery, locations } = await completeOnboarding(store, actor, SAMPLE_PILOT_FIXTURE)
    const location = locations[0]
    await updateStorefrontSettings(store, actor, {
      ...bakery.storefront, autoConfirmFixed: true, pickupReminders: true, showRemaining: true,
      pickupWindows: { [location.id]: ['10 AM–11 AM', '11 AM–12 PM'] },
      dailyItemLimits: { [location.id]: 1 },
    })
    const item = await addCatalogItem(store, actor, {
      name: 'Holiday box', priceCents: 2400, pricingType: 'fixed', photoId: '', photoUrl: '',
      dailyCapacity: 1, leadTimeHours: 0, listedOnShop: true,
    })
    const slug = bakery.storefront.slug
    const body = (email: string, allowWaitlist = true, expectedUnitPriceCents = 2400) => parseShopRequestInput({
      customerName: 'Alex Sample', email, fulfillment: 'pickup', preferredDate: later(14),
      locationId: location.id, pickupWindow: '10 AM–11 AM', allowWaitlist,
      items: [{ catalogItemId: item.id, quantity: 1, expectedUnitPriceCents }],
    })
    const [one, two] = await Promise.all([
      createPublicShopRequest(store, slug, body('first@example.test')),
      createPublicShopRequest(store, slug, body('second@example.test')),
    ])
    assert.deepEqual([one.status, two.status].sort(), ['confirmed', 'waitlisted'])
    const confirmed = one.status === 'confirmed' ? one : two
    const invoice = await store.getInvoiceByRequest(confirmed.id)
    assert.ok(invoice)
    assert.equal(invoice.status, 'open')
    assert.equal(invoice.balanceDueCents, 2400)
    const paidPart = await recordInvoiceDeposit(store, actor, invoice.id, 900)
    const summary = shopOrderSummary([one, two], [paidPart])
    assert.deepEqual([summary.orderCount, summary.orderValueCents, summary.recordedPaymentCents], [1, 2400, 900])
    assert.deepEqual([summary.rows[0].product, summary.rows[0].units, summary.rows[0].subtotalCents], ['Holiday box', 1, 2400])
    assert.deepEqual(await getPublicShopAvailability(store, slug, later(14), location.id), { [item.id]: 0 })
    const shop = await getPublicStorefront(store, slug)
    assert.equal('dailyItemLimits' in shop.bakery.storefront, false)
    assert.equal('dailyCapacity' in shop.catalog[0], false)
    await assert.rejects(createPublicShopRequest(store, slug, body('third@example.test', false)), /capacity/i)
    await assert.rejects(createPublicShopRequest(store, slug, body(confirmed.email)), /already on file/i)
    await assert.rejects(createPublicShopRequest(store, slug, body('new@example.test', true, 2399)), /price changed/i)
    await assert.rejects(createPublicShopRequest(store, slug, { ...body('window@example.test'), pickupWindow: 'wrong' }), /pickup windows/i)
    const anotherProduct = await addCatalogItem(store, actor, {
      name: 'Seasonal loaf', priceCents: 800, pricingType: 'fixed', photoId: '', photoUrl: '', dailyCapacity: 10, leadTimeHours: 0, listedOnShop: true,
    })
    const overflowAcrossProducts = await createPublicShopRequest(store, slug, parseShopRequestInput({
      customerName: 'Taylor', email: 'loaf@example.test', fulfillment: 'pickup', preferredDate: later(14), locationId: location.id,
      pickupWindow: '10 AM–11 AM', allowWaitlist: true, items: [{ catalogItemId: anotherProduct.id, quantity: 1, expectedUnitPriceCents: 800 }],
    }))
    assert.equal(overflowAcrossProducts.status, 'waitlisted')

    const token = orderStatusPath(keys.secret, slug, confirmed).split('/').at(-1)!
    const changed = await changePublicPickupWindow(store, slug, token, keys.secret, '11 AM–12 PM')
    assert.equal(changed.pickupWindow, '11 AM–12 PM')
    assert.equal((await store.getRequest(confirmed.id))?.pickupWindow, '11 AM–12 PM')
    await assert.rejects(changePublicPickupWindow(store, slug, token + 'x', keys.secret, '10 AM–11 AM'))
    await assert.rejects(changePublicPickupWindow(store, slug, token, keys.secret, 'not offered'))

    // Closing new ordering must not break an existing customer's pickup link.
    const currentSettings = (await store.getBakery(bakery.id))!.storefront
    await updateStorefrontSettings(store, actor, { ...currentSettings, enabled: false })
    const afterClosing = await changePublicPickupWindow(store, slug, token, keys.secret, '10 AM–11 AM')
    assert.equal(afterClosing.pickupWindow, '10 AM–11 AM')
    assert.equal(afterClosing.shopHref, null)
    await changePublicPickupWindow(store, slug, token, keys.secret, '11 AM–12 PM')

    const messages: Array<{ to: string; text: string }> = []
    const emails: OrderEmails = {
      channel: { from: 'orders@example.test', dailyLimit: 20, provider: { send: async message => { messages.push(message); return { state: 'sent', messageId: 'sample' } } } },
      log: new MemoryEmailLog(), contactEmail: async () => null, orderLink: emailOrderLink(keys, {}),
    }
    const fresh = (await store.getRequest(confirmed.id))!
    assert.equal((await sendAutomaticOrderConfirmation(store, emails, fresh, async () => true))?.state, 'sent')
    assert.equal((await sendAutomaticOrderConfirmation(store, emails, fresh, async () => true))?.state, 'sent')
    assert.equal((await sendAutomaticPickupReminder(store, emails, fresh.id, 'pickup_reminder_day', async () => true))?.state, 'sent')
    assert.equal((await sendAutomaticPickupReminder(store, emails, fresh.id, 'pickup_reminder_day', async () => true))?.state, 'sent')
    assert.equal(messages.length, 2)
    assert.ok(messages.every(message => message.to === confirmed.email))
    assert.ok(messages.every(message => message.text.includes('11 AM–12 PM')))
    assert.match(messages[0].text, /Order status: https:\/\/shop\.example/)
  })
}

test('weekly product days and holiday deadlines are enforced on the server', async () => {
  const store = new MemoryWorkspaceStore()
  const { bakery, locations } = await completeOnboarding(store, actor, SAMPLE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, actor, {
    name: 'Friday loaf', priceCents: 900, pricingType: 'fixed', photoId: '', photoUrl: '',
    dailyCapacity: 20, leadTimeHours: 0, listedOnShop: true, availableWeekdays: ['friday'],
  })
  const start = new Date(Date.now() + 14 * 86400000)
  const friday = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + (5 - start.getUTCDay() + 7) % 7))
  const date = friday.toISOString().slice(0, 10)
  const wrong = new Date(friday.getTime() + 86400000).toISOString().slice(0, 10)
  const request = (preferredDate: string) => parseShopRequestInput({
    customerName: 'Pat', email: 'pat@example.test', fulfillment: 'pickup', preferredDate, locationId: locations[0].id,
    items: [{ catalogItemId: item.id, quantity: 1, expectedUnitPriceCents: 900 }],
  })
  assert.equal((await createPublicShopRequest(store, bakery.storefront.slug, request(date))).status, 'requested')
  await assert.rejects(createPublicShopRequest(store, bakery.storefront.slug, request(wrong)), /not offered on that day/i)
  const drop = await addCatalogItem(store, actor, {
    name: 'Holiday box', priceCents: 2400, pricingType: 'fixed', photoId: '', photoUrl: '', dailyCapacity: 8,
    leadTimeHours: 0, listedOnShop: true, availableFrom: later(20), availableUntil: later(22), orderBy: later(10),
  })
  const dropRequest = (preferredDate: string) => parseShopRequestInput({
    customerName: 'Pat', email: 'drop@example.test', fulfillment: 'pickup', preferredDate, locationId: locations[0].id,
    items: [{ catalogItemId: drop.id, quantity: 1, expectedUnitPriceCents: 2400 }],
  })
  await assert.rejects(createPublicShopRequest(store, bakery.storefront.slug, dropRequest(later(19))), /available from/i)
  await assert.rejects(createPublicShopRequest(store, bakery.storefront.slug, dropRequest(later(23))), /available through/i)
  assert.equal((await createPublicShopRequest(store, bakery.storefront.slug, dropRequest(later(21)))).status, 'requested')
  const ended = await addCatalogItem(store, actor, {
    name: 'Expired drop', priceCents: 2000, photoId: '', photoUrl: '', dailyCapacity: 1, leadTimeHours: 0,
    listedOnShop: true, orderBy: later(-2),
  })
  assert.equal((await getPublicStorefront(store, bakery.storefront.slug)).catalog.some(row => row.id === ended.id), false)
})

test('demo workspace and sample shop share the same products, prices and notice periods', async () => {
  const { store, membership } = await createSampleBakery()
  const actual = await store.listCatalog(membership.bakeryId)
  const facts = (items: Array<{ name: string; priceCents: number; leadTimeHours: number; pricingType?: string; priceNote: string; description: string; category: string }>) =>
    items.map(item => [item.name, item.priceCents, item.leadTimeHours, item.pricingType, item.priceNote, item.description, item.category]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  assert.deepEqual(facts(DEMO_SHOP_STOREFRONT.catalog), facts(actual))
  assert.equal((await store.getBakery(membership.bakeryId))?.storefront.autoConfirmFixed, DEMO_SHOP_STOREFRONT.bakery.storefront.autoConfirmFixed)
  assert.match(JSON.stringify(DEMO_SHOP_STOREFRONT), /Sample shop/)
})

test('reminder times use the bakery time zone across winter and summer', () => {
  assert.deepEqual(duePickupReminder(new Date('2027-02-12T17:05:00Z'), 'America/New_York'), { date: '2027-02-13', kind: 'pickup_reminder_before' })
  assert.deepEqual(duePickupReminder(new Date('2027-07-10T12:05:00Z'), 'America/New_York'), { date: '2027-07-10', kind: 'pickup_reminder_day' })
  assert.equal(duePickupReminder(new Date('2027-07-10T13:05:00Z'), 'America/New_York'), null)
  assert.equal(duePickupReminder(new Date(), 'Not/A_Timezone'), null)
})

test('share metadata uses only the selected public product', () => {
  const item = DEMO_SHOP_STOREFRONT.catalog[0]
  const meta = shopMetadata(DEMO_SHOP_STOREFRONT, undefined, item.id, 'https://www.doughforge.com')
  assert.match(String(meta.title), new RegExp(item.name))
  assert.match(String(meta.openGraph?.url), /product=/)
  const missing = shopMetadata(DEMO_SHOP_STOREFRONT, undefined, 'private-id', 'https://www.doughforge.com')
  assert.doesNotMatch(String(missing.openGraph?.url), /private-id/)
})

test('bakery Meta events require consent and target only the bakery pixel', () => {
  const tags = { metaPixelId: '123456789012345', googleAdsId: '', googleConversionLabel: '' }
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const calls: unknown[][] = []
  let consent = 'denied'
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: (key: string) => key === shopConsentKey('bakery', tags) ? consent : null }, fbq: (...args: unknown[]) => calls.push(args) } })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => ({}) } })
  try {
    trackShopEvent('bakery', tags, 'AddToCart', { content_ids: ['cookie'] })
    assert.equal(calls.length, 0)
    consent = 'granted'
    trackShopEvent('bakery', tags, 'AddToCart', { content_ids: ['cookie'] })
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].slice(0, 3), ['trackSingle', tags.metaPixelId, 'AddToCart'])
    assert.doesNotMatch(JSON.stringify(calls), /email|phone|Purchase/i)
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else delete (globalThis as { window?: unknown }).window
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete (globalThis as { document?: unknown }).document
  }
})
