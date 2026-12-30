import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { SAMPLE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { toPublicShopRequestReceipt } from '../lib/workspace/profile'
import {
  addCatalogItem,
  calendarDateInTimeZone,
  completeOnboarding,
  createPublicShopRequest,
  getCatalogPhotoForActor,
  getPublicStorefront,
  getPublicStorefrontPhoto,
  getWorkspaceSnapshot,
  importSalesCsv,
  listShopRequests,
  updateShopRequestStatus,
  uploadCatalogPhoto,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { isCalendarDate, parseCatalogPhotoUpload, parseSalesCsv, parseShopRequestInput, parseStorefrontInput } from '../lib/workspace/validation'
import { getWorkspaceHealth } from '../lib/workspace/health'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function requestBody(catalogItemId: string, quantity: number, locationId: string, email = 'alex@example.test') {
  return parseShopRequestInput({
    customerName: 'Alex Baker',
    email,
    phone: '555-0100',
    fulfillment: 'pickup',
    preferredDate: later(5),
    locationId,
    notes: 'No nuts',
    items: [{ catalogItemId, quantity }],
  })
}

test('logged-out onboarding and private photos are denied', async () => {
  const store = new MemoryWorkspaceStore()
  await assert.rejects(() => completeOnboarding(store, null, SAMPLE_PILOT_FIXTURE), WorkspaceAuthError)
  const snapshot = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE)
  const photo = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([1, 2, 3, 4])))
  await assert.rejects(() => getCatalogPhotoForActor(store, null, photo.id), WorkspaceAuthError)
  await assert.rejects(() => getWorkspaceSnapshot(store, null), WorkspaceAuthError)
  assert.equal(snapshot.bakery.onboardingComplete, true)
})

test('onboarding goals and storefront settings persist after a later profile save', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE)
  const slug = first.bakery.storefront.slug
  const updated = await completeOnboarding(store, owner, {
    ...SAMPLE_PILOT_FIXTURE,
    name: 'Harbor Loaf Bakery Updated',
    goals: { weeklyOrders: 72, weeklyRevenueCents: 200000 },
    voiceSample: 'Updated sample voice.',
  })
  const reloaded = await getWorkspaceSnapshot(store, owner)
  assert.equal(updated.bakery.name, 'Harbor Loaf Bakery Updated')
  assert.equal(reloaded?.bakery.goals.weeklyOrders, 72)
  assert.equal(reloaded?.bakery.voiceSample, 'Updated sample voice.')
  assert.equal(reloaded?.bakery.storefront.slug, slug)
  assert.equal(reloaded?.bakery.onboardingComplete, true)
})

test('sales, photos, and requests stay inside one bakery', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const second = await completeOnboarding(store, otherOwner, { ...SAMPLE_PILOT_FIXTURE, name: 'Other Bakery' }, { seedSampleCatalog: true })
  await importSalesCsv(store, owner, parseSalesCsv('item,quantity,revenue,date\nCookie box,2,36.00,2026-12-21'))
  const photo = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([7, 7, 7, 7])))
  const listed = await addCatalogItem(store, owner, {
    name: 'Listed photo loaf',
    priceCents: 900,
    photoUrl: '',
    photoId: photo.id,
    dailyCapacity: 8,
    leadTimeHours: 24,
    listedOnShop: true,
  })
  const request = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(listed.id, 1, first.locations[0].id))

  const ownerView = await getWorkspaceSnapshot(store, owner)
  const otherView = await getWorkspaceSnapshot(store, otherOwner)
  assert.equal(ownerView?.sales.length, 1)
  assert.equal(otherView?.sales.length, 0)
  assert.equal(otherView?.photos.length, 0)
  assert.equal((await listShopRequests(store, otherOwner)).length, 0)
  await assert.rejects(() => getWorkspaceSnapshot(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getCatalogPhotoForActor(store, otherOwner, photo.id), WorkspaceNotFoundError)
  await assert.rejects(() => updateShopRequestStatus(store, otherOwner, request.id, 'declined'), WorkspaceNotFoundError)
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(second.catalog[0].id, 1, first.locations[0].id, 'foreign@example.test')),
    WorkspaceValidationError
  )
})

test('employees add photos but cannot confirm requests; managers can', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE, { seedSampleCatalog: true })
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: snapshot.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-manager',
    bakeryId: snapshot.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })
  const request = await createPublicShopRequest(store, snapshot.bakery.storefront.slug, requestBody(snapshot.catalog[0].id, 1, snapshot.locations[0].id))

  const employeeView = await getWorkspaceSnapshot(store, employee, snapshot.bakery.id)
  assert.equal(employeeView?.requests[0]?.id, request.id)
  await assert.rejects(() => updateShopRequestStatus(store, employee, request.id, 'confirmed', snapshot.bakery.id), WorkspaceForbiddenError)
  const added = await uploadCatalogPhoto(store, employee, parseCatalogPhotoUpload('image/png', new Uint8Array([1, 2, 3])), snapshot.bakery.id)
  assert.equal(added.addedBy, employee.userId)

  const photo = await uploadCatalogPhoto(store, manager, parseCatalogPhotoUpload('image/webp', new Uint8Array([4, 5, 6])), snapshot.bakery.id)
  const confirmed = await updateShopRequestStatus(store, manager, request.id, 'confirmed', snapshot.bakery.id)
  assert.equal(photo.bakeryId, snapshot.bakery.id)
  assert.equal(confirmed.status, 'confirmed')
})

test('private and unlisted photos are not served on the public shop', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...SAMPLE_PILOT_FIXTURE, name: 'Other Bakery' })
  const privatePhoto = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([1, 1, 1, 1])))
  const hiddenPhoto = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([2, 2, 2, 2])))
  const listedPhoto = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([3, 3, 3, 3])))
  await addCatalogItem(store, owner, {
    name: 'Hidden cake',
    priceCents: 1200,
    photoUrl: '',
    photoId: hiddenPhoto.id,
    dailyCapacity: 2,
    leadTimeHours: 24,
    listedOnShop: false,
  })
  await addCatalogItem(store, owner, {
    name: 'Listed cake',
    priceCents: 1400,
    photoUrl: '',
    photoId: listedPhoto.id,
    dailyCapacity: 2,
    leadTimeHours: 24,
    listedOnShop: true,
  })

  await assert.rejects(() => getPublicStorefrontPhoto(store, first.bakery.storefront.slug, privatePhoto.id), WorkspaceNotFoundError)
  await assert.rejects(() => getPublicStorefrontPhoto(store, first.bakery.storefront.slug, hiddenPhoto.id), WorkspaceNotFoundError)
  await assert.rejects(() => getPublicStorefrontPhoto(store, second.bakery.storefront.slug, listedPhoto.id), WorkspaceNotFoundError)
  const served = await getPublicStorefrontPhoto(store, first.bakery.storefront.slug, listedPhoto.id)
  assert.equal(served.bytes.byteLength, 4)
})

test('public shop catalog omits tenant, capacity, and listing internals', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE, { seedSampleCatalog: true })
  await addCatalogItem(store, owner, {
    name: 'Hidden rolls',
    priceCents: 500,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 24,
    listedOnShop: false,
  })
  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const keys = Object.keys(shop.catalog[0] ?? {}).sort()
  assert.deepEqual(keys, [
    'availableFrom',
    'availableUntil',
    'availableWeekdays',
    'category',
    'ctaLabel',
    'description',
    'fulfillment',
    'id',
    'leadTimeHours',
    'name',
    'noticeLabel',
    'occasion',
    'orderBy',
    'photoId',
    'photoUrl',
    'priceCents',
    'priceNote',
    'pricingType',
  ])
  assert.equal('goals' in shop.bakery, false)
  assert.equal('voiceSample' in shop.bakery, false)
  assert.equal(shop.catalog.some((item) => item.name === 'Hidden rolls'), false)
  assert.equal(JSON.stringify(shop).includes(first.bakery.id), false)
  assert.equal(JSON.stringify(shop).includes('dailyCapacity'), false)
  assert.equal(JSON.stringify(shop).includes('locationCapacities'), false)
  assert.equal(shop.bakery.locations.every((location) => location.id && location.name && location.city && location.region), true)
})

test('shop requests reject impossible dates, waitlist split-line over-capacity, and public receipts omit bakery IDs', async () => {
  assert.equal(isCalendarDate('2026-02-31'), false)
  assert.equal(isCalendarDate('2026-13-01'), false)
  assert.throws(() => parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate: '2026-02-31',
    notes: '',
    items: [{ catalogItemId: 'item-1', quantity: 1 }],
  }), WorkspaceValidationError)
  assert.throws(() => parseStorefrontInput({
    headline: 'Holiday shop',
    earliestRequestDate: '2026-02-31',
  }), WorkspaceValidationError)

  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, owner, {
    name: 'Capacity cake',
    priceCents: 1000,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 5,
    leadTimeHours: 0,
    listedOnShop: true,
  })

  const split = await createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'split@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate: later(3),
    locationId: first.locations[0].id,
    notes: '',
    items: [
      { catalogItemId: item.id, quantity: 3 },
      { catalogItemId: item.id, quantity: 3 },
    ],
  }))
  assert.equal(split.status, 'waitlisted')
  assert.equal(split.items[0]?.quantity, 6)

  const accepted = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 2, first.locations[0].id, 'ok@example.test'))
  const receipt = toPublicShopRequestReceipt(accepted)
  assert.equal('bakeryId' in receipt, false)
  assert.equal('email' in receipt, false)
  assert.equal(receipt.status, 'requested')
  assert.equal(accepted.items[0]?.quantity, 2)

  const overflow = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 4, first.locations[0].id, 'second@example.test'))
  assert.equal(overflow.status, 'waitlisted')
})

test('bakery-local calendar dates differ from UTC around midnight', () => {
  const instant = new Date('2026-12-26T03:30:00Z')
  assert.equal(calendarDateInTimeZone(instant, 'UTC'), '2026-12-26')
  assert.equal(calendarDateInTimeZone(instant, 'America/New_York'), '2026-12-25')
})

test('workspace health stays closed when the auth secret is too short', async () => {
  const health = await getWorkspaceHealth(async () => undefined, {
    MONGODB_URI: 'mongodb://127.0.0.1:27017',
    MONGODB_DB: 'doughforge',
    BETTER_AUTH_SECRET: 'too-short',
  })
  assert.equal(health.ok, false)
  assert.equal(health.configured, false)
})
