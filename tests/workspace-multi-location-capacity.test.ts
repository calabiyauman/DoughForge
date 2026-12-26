import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { toPublicShopRequestReceipt } from '../lib/workspace/profile'
import {
  addCatalogItem,
  completeOnboarding,
  createPublicShopRequest,
  getProductionList,
  getPublicStorefront,
  getWorkspaceSnapshot,
  listLocationCapacities,
  updateCatalogLocationCapacities,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseLocationCapacityUpdate, parseShopRequestInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function requestBody(catalogItemId: string, quantity: number, locationId: string, email: string, preferredDate: string) {
  return parseShopRequestInput({
    customerName: 'Alex Baker',
    email,
    phone: '',
    fulfillment: 'pickup',
    preferredDate,
    locationId,
    notes: '',
    items: [{ catalogItemId, quantity }],
  })
}

test('existing catalog items inherit daily capacity at each bakery location', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const rolls = snapshot.catalog.find((item) => item.name === 'Cinnamon rolls')
  assert.ok(rolls)
  assert.equal(snapshot.locations.length, 2)
  for (const location of snapshot.locations) {
    assert.equal(rolls.locationCapacities[location.id], rolls.dailyCapacity)
  }

  const capacities = await listLocationCapacities(store, owner)
  const row = capacities.find((entry) => entry.catalogItemId === rolls.id)
  assert.equal(row?.locations.length, 2)
  assert.equal(row?.locations.every((location) => location.dailyCapacity === 24), true)
})

test('multi-location shops require a location and reserve capacity per location', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const johnsonburg = first.locations.find((location) => location.city === 'Johnsonburg')
  const kane = first.locations.find((location) => location.city === 'Kane')
  assert.ok(johnsonburg)
  assert.ok(kane)

  const item = await addCatalogItem(store, owner, {
    name: 'Location cake',
    priceCents: 1800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  await updateCatalogLocationCapacities(store, owner, item.id, {
    [johnsonburg.id]: 4,
    [kane.id]: 2,
  })

  const preferredDate = later(4)
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
      customerName: 'Alex Baker',
      email: 'missing@example.test',
      phone: '',
      fulfillment: 'pickup',
      preferredDate,
      notes: '',
      items: [{ catalogItemId: item.id, quantity: 1 }],
    })),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 1, 'foreign-location', 'bad@example.test', preferredDate)),
    WorkspaceValidationError
  )

  const filled = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 4, johnsonburg.id, 'johnsonburg@example.test', preferredDate)
  )
  assert.equal(filled.status, 'requested')
  assert.equal(filled.locationId, johnsonburg.id)
  assert.match(filled.locationName, /Johnsonburg/)

  const sameLocationOverflow = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, johnsonburg.id, 'wait-j@example.test', preferredDate)
  )
  assert.equal(sameLocationOverflow.status, 'waitlisted')

  const otherLocation = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, kane.id, 'kane@example.test', preferredDate)
  )
  assert.equal(otherLocation.status, 'requested')
  assert.equal(otherLocation.locationName.includes('Kane'), true)

  const kaneOverflow = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, kane.id, 'wait-k@example.test', preferredDate)
  )
  assert.equal(kaneOverflow.status, 'waitlisted')

  const receipt = toPublicShopRequestReceipt(otherLocation)
  assert.equal(receipt.locationName.includes('Kane'), true)
  assert.equal('bakeryId' in receipt, false)
  assert.equal('locationId' in receipt, false)
})

test('waitlist promotion stays on the declined request location', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const johnsonburg = first.locations[0]
  const kane = first.locations[1]
  assert.ok(johnsonburg)
  assert.ok(kane)
  const item = await addCatalogItem(store, owner, {
    name: 'Waitlist loaf',
    priceCents: 900,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 2,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const preferredDate = later(3)
  const reserved = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, johnsonburg.id, 'hold@example.test', preferredDate)
  )
  const waiting = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, johnsonburg.id, 'wait@example.test', preferredDate)
  )
  const kaneOrder = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, kane.id, 'kane-hold@example.test', preferredDate)
  )
  assert.equal(waiting.status, 'waitlisted')
  assert.equal(kaneOrder.status, 'requested')

  await updateShopRequestStatus(store, owner, reserved.id, 'declined')
  const snapshot = await getWorkspaceSnapshot(store, owner)
  assert.equal(snapshot?.requests.find((request) => request.id === waiting.id)?.status, 'requested')
  assert.equal(snapshot?.requests.find((request) => request.id === kaneOrder.id)?.status, 'requested')
})

test('production lists can filter and label orders by location', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const johnsonburg = first.locations[0]
  const kane = first.locations[1]
  assert.ok(johnsonburg)
  assert.ok(kane)
  const item = await addCatalogItem(store, owner, {
    name: 'Bake cake',
    priceCents: 1200,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 8,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const preferredDate = later(5)
  const firstRequest = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, johnsonburg.id, 'one@example.test', preferredDate)
  )
  const secondRequest = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 3, kane.id, 'two@example.test', preferredDate)
  )
  await updateShopRequestStatus(store, owner, firstRequest.id, 'confirmed')
  await updateShopRequestStatus(store, owner, secondRequest.id, 'confirmed')

  const all = await getProductionList(store, owner, preferredDate)
  assert.equal(all.orders.length, 2)
  assert.equal(all.locationName, 'All locations')
  assert.equal(all.orders.some((order) => order.locationName.includes('Johnsonburg')), true)
  assert.equal(all.items[0]?.quantity, 5)

  const filtered = await getProductionList(store, owner, preferredDate, undefined, kane.id)
  assert.equal(filtered.orders.length, 1)
  assert.equal(filtered.orders[0]?.locationId, kane.id)
  assert.equal(filtered.items[0]?.quantity, 3)
  assert.match(filtered.locationName, /Kane/)

  await assert.rejects(() => getProductionList(store, owner, preferredDate, undefined, 'missing-location'), WorkspaceNotFoundError)
})

test('owners and managers can edit location capacities while employees and other bakeries cannot', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-manager-locations',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-employee-locations',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const item = await addCatalogItem(store, owner, {
    name: 'Capacity rolls',
    priceCents: 400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 12,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const johnsonburg = first.locations[0]
  assert.ok(johnsonburg)

  const managerUpdate = await updateCatalogLocationCapacities(store, manager, item.id, { [johnsonburg.id]: 6 }, first.bakery.id)
  assert.equal(managerUpdate.locationCapacities[johnsonburg.id], 6)

  const employeeView = await listLocationCapacities(store, employee, first.bakery.id)
  assert.equal(employeeView[0]?.locations.find((location) => location.locationId === johnsonburg.id)?.dailyCapacity, 6)
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, employee, item.id, { [johnsonburg.id]: 1 }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(() => listLocationCapacities(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, otherOwner, item.id, { [johnsonburg.id]: 1 }),
    WorkspaceNotFoundError
  )
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, owner, item.id, { 'not-this-bakery': 3 }),
    WorkspaceValidationError
  )
  assert.throws(() => parseLocationCapacityUpdate({ locationCapacities: { [johnsonburg.id]: -1 } }), WorkspaceValidationError)
})

test('public shop payloads omit bakery IDs, capacity internals, and kitchen data', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const payload = JSON.stringify(shop)
  assert.equal(payload.includes(first.bakery.id), false)
  assert.equal(payload.includes('dailyCapacity'), false)
  assert.equal(payload.includes('locationCapacities'), false)
  assert.equal(payload.includes('costCents'), false)
  assert.equal(shop.bakery.locations.length, 2)
  assert.equal(shop.bakery.locations[0]?.id, first.locations[0]?.id)
  assert.equal('bakeryId' in (shop.bakery.locations[0] ?? {}), false)
})

test('profile saves keep location IDs so stored capacities stay attached', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const originalIds = first.locations.map((location) => location.id)
  const updated = await completeOnboarding(store, owner, {
    ...KAY_AND_ROSE_PILOT_FIXTURE,
    name: 'Kay & Rose Updated',
  })
  assert.deepEqual(updated.locations.map((location) => location.id), originalIds)
})
