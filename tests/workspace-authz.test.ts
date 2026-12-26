import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import {
  addCatalogItem,
  completeOnboarding,
  exportBakeryBackup,
  getCampaignForActor,
  getCatalogPhotoForActor,
  getWorkspaceSnapshot,
  importSalesCsv,
  saveCampaignDraft,
  updateCatalogItem,
  uploadCatalogPhoto,
  createPublicShopRequest,
  getPublicStorefront,
  updateShopRequestStatus,
  updateStorefrontSettings,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseCampaignDraftInput, parseCatalogItemInput, parseCatalogPhotoUpload, parseOnboardingInput, parseSalesCsv, parseShopRequestInput } from '../lib/workspace/validation'
import { getWorkspaceHealth } from '../lib/workspace/health'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }

test('logged-out workspace access is denied', async () => {
  const store = new MemoryWorkspaceStore()
  await assert.rejects(() => getWorkspaceSnapshot(store, null), WorkspaceAuthError)
  await assert.rejects(() => saveCampaignDraft(store, null, { title: 'Draft', detail: '' }), WorkspaceAuthError)
})

test('first owner onboarding persists bakery profile and campaign draft', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  assert.equal(snapshot.bakery.name, 'Kay & Rose')
  assert.equal(snapshot.bakery.timezone, 'America/New_York')
  assert.deepEqual(snapshot.locations.map((location) => location.city), ['Johnsonburg', 'Kane'])
  assert.equal(snapshot.bakery.goals.weeklyOrders, 60)
  assert.equal(snapshot.bakery.defaultLeadTimeHours, 24)
  assert.equal(snapshot.membership.role, 'owner')

  const draft = await saveCampaignDraft(store, owner, {
    title: 'Saturday cinnamon rolls',
    detail: 'Pickup in Johnsonburg after 9.',
  })

  const reloaded = await getWorkspaceSnapshot(store, owner)
  assert.equal(reloaded?.campaigns[0]?.id, draft.id)
  assert.equal(reloaded?.campaigns[0]?.title, 'Saturday cinnamon rolls')
})

test('forged bakery and campaign IDs cannot cross tenant boundaries', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, {
    ...KAY_AND_ROSE_PILOT_FIXTURE,
    name: 'Other Bakery',
  })
  const foreignDraft = await saveCampaignDraft(store, otherOwner, { title: 'Secret special', detail: 'Do not leak' })

  await assert.rejects(() => getWorkspaceSnapshot(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getCampaignForActor(store, owner, foreignDraft.id), WorkspaceNotFoundError)
  await assert.rejects(
    () => saveCampaignDraft(store, owner, { title: 'Hijack', detail: '' }, { campaignId: foreignDraft.id }),
    WorkspaceNotFoundError
  )
  await assert.rejects(
    () => saveCampaignDraft(store, owner, { title: 'Hijack', detail: '' }, { bakeryId: second.bakery.id }),
    WorkspaceForbiddenError
  )
  assert.equal(first.bakery.id === second.bakery.id, false)
})

test('employees can save drafts but cannot update bakery onboarding', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: snapshot.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const draft = await saveCampaignDraft(store, employee, { title: 'Staff draft', detail: 'Needs review' }, { bakeryId: snapshot.bakery.id })
  assert.equal(draft.bakeryId, snapshot.bakery.id)

  await assert.rejects(
    () => completeOnboarding(store, employee, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Changed' }),
    WorkspaceForbiddenError
  )
})

test('onboarding and campaign validation reject incomplete payloads', () => {
  assert.throws(() => parseOnboardingInput({ name: 'Kay & Rose' }), WorkspaceValidationError)
  assert.throws(() => parseCampaignDraftInput({ title: '' }), WorkspaceValidationError)
  assert.throws(() => parseCatalogItemInput({ name: 'Rolls', priceCents: 4.5 }), WorkspaceValidationError)
  assert.throws(() => parseSalesCsv('item,quantity\nRolls,2'), WorkspaceValidationError)
})

test('catalog, sales import, and bakery export stay inside one tenant', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })

  const item = await addCatalogItem(store, owner, {
    name: 'Cinnamon rolls',
    priceCents: 400,
    photoUrl: 'https://example.test/rolls.jpg',
    photoId: '',
    dailyCapacity: 24,
    leadTimeHours: 18,
  })
  const imported = await importSalesCsv(store, owner, parseSalesCsv('item,quantity,revenue,date\nCinnamon rolls,12,48.00,2026-12-20'))
  const backup = await exportBakeryBackup(store, owner)

  assert.equal(item.bakeryId, first.bakery.id)
  assert.equal(imported[0]?.bakeryId, first.bakery.id)
  assert.equal(imported[0]?.revenueCents, 4800)
  assert.equal(backup.catalog[0]?.name, 'Cinnamon rolls')
  assert.equal(backup.sales[0]?.quantity, 12)
  assert.equal(backup.usage.catalogItems, 1)

  await assert.rejects(
    () => addCatalogItem(store, otherOwner, {
      name: 'Hijack',
      priceCents: 100,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 1,
      leadTimeHours: 1,
    }, first.bakery.id),
    WorkspaceForbiddenError
  )
})

test('employees can read catalog data through the snapshot but cannot import sales', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: snapshot.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  await addCatalogItem(store, owner, {
    name: 'Cookie box',
    priceCents: 1800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 10,
    leadTimeHours: 24,
  })

  const employeeView = await getWorkspaceSnapshot(store, employee, snapshot.bakery.id)
  assert.equal(employeeView?.catalog[0]?.name, 'Cookie box')
  await assert.rejects(
    () => addCatalogItem(store, employee, {
      name: 'Staff item',
      priceCents: 100,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 1,
      leadTimeHours: 1,
    }, snapshot.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => importSalesCsv(store, employee, parseSalesCsv('item,quantity,revenue,date\nCookie box,2,36.00,2026-12-21'), snapshot.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => exportBakeryBackup(store, employee, snapshot.bakery.id),
    WorkspaceForbiddenError
  )
})

test('sample catalog seeding, photo uploads, and catalog edits stay tenant-scoped', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  assert.equal(first.catalog.length, 3)

  const photo = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([1, 2, 3, 4])))
  const item = await addCatalogItem(store, owner, {
    name: 'Photo loaf',
    priceCents: 900,
    photoUrl: '',
    photoId: photo.id,
    dailyCapacity: 8,
    leadTimeHours: 24,
  })
  const updated = await updateCatalogItem(store, owner, item.id, {
    name: 'Photo loaf',
    priceCents: 950,
    photoUrl: '',
    photoId: photo.id,
    dailyCapacity: 8,
    leadTimeHours: 24,
  })
  const loaded = await getCatalogPhotoForActor(store, owner, photo.id)
  const snapshot = await getWorkspaceSnapshot(store, owner)

  assert.equal(updated.priceCents, 950)
  assert.equal(loaded.bytes.byteLength, 4)
  assert.equal(snapshot?.usage.photoCount, 1)
  assert.equal(snapshot?.usage.photoBytes, 4)

  await assert.rejects(() => getCatalogPhotoForActor(store, otherOwner, photo.id), WorkspaceNotFoundError)
  await assert.rejects(
    () => updateCatalogItem(store, otherOwner, item.id, {
      name: 'Stolen',
      priceCents: 1,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 1,
      leadTimeHours: 1,
    }),
    WorkspaceNotFoundError
  )
  assert.throws(() => parseCatalogPhotoUpload('image/svg+xml', new Uint8Array([1])), /JPEG, PNG, or WebP/)
})

test('workspace health fails closed until Mongo is configured and reachable', async () => {
  const missing = await getWorkspaceHealth(async () => undefined, { MONGODB_URI: '', MONGODB_DB: 'doughforge' })
  assert.equal(missing.ok, false)
  assert.equal(missing.configured, false)
  assert.deepEqual(missing.missing, ['MONGODB_URI', 'BETTER_AUTH_SECRET'])

  const down = await getWorkspaceHealth(async () => {
    throw new Error('mongo down')
  }, {
    MONGODB_URI: 'mongodb://127.0.0.1:27017',
    MONGODB_DB: 'doughforge',
    BETTER_AUTH_SECRET: '12345678901234567890123456789012',
  })
  assert.equal(down.ok, false)
  assert.equal(down.mongo, 'error')
})

test('public shop requests stay on one bakery and can be confirmed from the workspace', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  const item = first.catalog[0]
  assert.ok(item)
  assert.ok(first.bakery.storefront.slug)

  const publicShop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(publicShop.catalog.length, 3)

  const preferredDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  const request = await createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate,
    locationId: first.locations[0].id,
    notes: 'No nuts',
    items: [{ catalogItemId: item.id, quantity: 2 }],
  }))
  assert.equal(request.bakeryId, first.bakery.id)
  assert.equal(request.status, 'requested')

  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
      customerName: 'Alex Baker',
      email: 'alex@example.test',
      phone: '',
      fulfillment: 'pickup',
      preferredDate,
      locationId: first.locations[0].id,
      notes: 'No nuts',
      items: [{ catalogItemId: item.id, quantity: 2 }],
    })),
    WorkspaceValidationError
  )

  const confirmed = await updateShopRequestStatus(store, owner, request.id, 'confirmed')
  assert.equal(confirmed.status, 'confirmed')
  await assert.rejects(() => updateShopRequestStatus(store, otherOwner, request.id, 'declined'), WorkspaceNotFoundError)

  store.seedMembership({
    id: 'membership-employee-shop',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  await assert.rejects(
    () => updateStorefrontSettings(store, employee, {
      enabled: false,
      headline: 'Hidden',
      intro: '',
      banner: '',
      earliestRequestDate: '',
      pickupNote: '',
      deliveryNote: '',
      deliveryFeeCents: 0,
      freeDeliveryOverCents: 0,
      depositPercent: 0,
      replyNote: '',
    }, first.bakery.id),
    WorkspaceForbiddenError
  )
})
