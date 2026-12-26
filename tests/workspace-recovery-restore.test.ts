import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { roleAllows } from '../lib/workspace/authorization'
import { parseBakeryRestoreInput, roundTripOperationalExport } from '../lib/workspace/restore'
import {
  addCatalogItem,
  addIngredient,
  completeOnboarding,
  createPublicShopRequest,
  exportBakeryBackup,
  getPublicStorefront,
  getWorkspaceSnapshot,
  previewBakeryRestore,
  recordPublicAnalyticsEvent,
  restoreBakeryFromBackup,
  saveRecipe,
  updateCatalogItem,
  updateShopRequestStatus,
  uploadCatalogPhoto,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import {
  parseCatalogPhotoUpload,
  parseIngredientInput,
  parsePublicAnalyticsIntake,
  parseRecipeInput,
  parseShopRequestInput,
} from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function requestBody(catalogItemId: string, quantity: number, locationId: string) {
  return parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '555-0100',
    fulfillment: 'pickup',
    preferredDate: later(5),
    locationId,
    notes: 'No nuts',
    items: [{ catalogItemId, quantity }],
  })
}

async function seedBakery(store: MemoryWorkspaceStore) {
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-manager',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  const photo = await uploadCatalogPhoto(store, owner, parseCatalogPhotoUpload('image/png', new Uint8Array([1, 2, 3, 4])))
  const item = await addCatalogItem(store, owner, {
    name: 'Cinnamon rolls',
    priceCents: 400,
    photoUrl: '',
    photoId: photo.id,
    dailyCapacity: 8,
    leadTimeHours: 18,
  })
  const flour = await addIngredient(store, owner, parseIngredientInput({
    name: 'Flour',
    unit: 'g',
    onHandQuantity: 1000,
  }))
  await saveRecipe(store, owner, parseRecipeInput({
    catalogItemId: item.id,
    yieldQuantity: 12,
    notes: '',
    ingredients: [{ ingredientId: flour.id, quantity: 500 }],
  }))
  const reserved = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, first.locations[0].id)
  )
  await updateShopRequestStatus(store, owner, reserved.id, 'confirmed')
  await recordPublicAnalyticsEvent(store, parsePublicAnalyticsIntake({
    name: 'page_view',
    path: `/shop/${first.bakery.storefront.slug}`,
    surface: 'shop',
    slug: first.bakery.storefront.slug,
  }), null)
  await addCatalogItem(store, otherOwner, {
    name: 'Secret loaf',
    priceCents: 900,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 12,
  })
  return { first, second, item, photo }
}

test('privacy export contents round-trip in memory and restore the same bakery tenant', async () => {
  const store = new MemoryWorkspaceStore()
  const { first, second, item, photo } = await seedBakery(store)
  const backup = await exportBakeryBackup(store, owner)
  const cloned = JSON.parse(JSON.stringify(backup))
  const before = roundTripOperationalExport(backup)
  const clonedRoundTrip = roundTripOperationalExport(cloned)

  assert.deepEqual(clonedRoundTrip, before)
  assert.equal(cloned.bakery.id, first.bakery.id)
  assert.equal(JSON.stringify(backup).includes(second.bakery.id), false)
  assert.equal(JSON.stringify(backup).includes('Secret loaf'), false)
  assert.equal(JSON.stringify(backup).includes('password'), false)

  await updateCatalogItem(store, owner, item.id, {
    name: 'Changed rolls',
    priceCents: item.priceCents,
    photoUrl: item.photoUrl,
    photoId: item.photoId,
    dailyCapacity: item.dailyCapacity,
    leadTimeHours: item.leadTimeHours,
  })
  assert.equal((await getWorkspaceSnapshot(store, owner))?.catalog[0]?.name, 'Changed rolls')

  const preview = await previewBakeryRestore(store, manager, {
    confirm: '',
    dryRun: true,
    export: cloned,
  }, first.bakery.id)
  assert.equal(preview.dryRun, true)
  assert.equal(preview.bakeryId, first.bakery.id)
  assert.equal(preview.counts.catalog, 1)
  assert.equal(preview.photosKept, 1)
  assert.equal((await getWorkspaceSnapshot(store, owner))?.catalog[0]?.name, 'Changed rolls')

  const restored = await restoreBakeryFromBackup(store, owner, {
    confirm: first.bakery.storefront.slug,
    dryRun: false,
    export: cloned,
  })
  const after = await exportBakeryBackup(store, owner)
  const snapshot = await getWorkspaceSnapshot(store, owner)
  const keptPhoto = await store.getPhotoBytes(photo.id)

  assert.equal(restored.restored, true)
  assert.equal(restored.bakeryId, first.bakery.id)
  assert.equal(snapshot?.bakery.id, first.bakery.id)
  assert.equal(snapshot?.catalog[0]?.name, 'Cinnamon rolls')
  assert.equal(keptPhoto?.bytes.byteLength, 4)
  assert.deepEqual(roundTripOperationalExport(after), before)
  assert.equal((await getPublicStorefront(store, first.bakery.storefront.slug)).catalog[0]?.name, 'Cinnamon rolls')
  assert.equal((await getWorkspaceSnapshot(store, otherOwner))?.catalog[0]?.name, 'Secret loaf')
})

test('restore fails closed for the wrong tenant, role, confirmation, and secrets', async () => {
  const store = new MemoryWorkspaceStore()
  const { first, second } = await seedBakery(store)
  const backup = await exportBakeryBackup(store, owner)
  const otherBackup = await exportBakeryBackup(store, otherOwner)
  const withSecrets = { ...backup, password: 'nope', sessionToken: 'abc' }

  assert.equal(roleAllows('owner', 'restore-bakery'), true)
  assert.equal(roleAllows('manager', 'restore-bakery'), false)
  assert.equal(roleAllows('manager', 'preview-restore-bakery'), true)
  assert.equal(roleAllows('employee', 'preview-restore-bakery'), false)
  assert.throws(() => parseBakeryRestoreInput({ dryRun: false, export: backup }), WorkspaceValidationError)

  await assert.rejects(() => previewBakeryRestore(store, null, { confirm: '', dryRun: true, export: backup }), WorkspaceAuthError)
  await assert.rejects(
    () => previewBakeryRestore(store, employee, { confirm: '', dryRun: true, export: backup }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => restoreBakeryFromBackup(store, manager, { confirm: first.bakery.storefront.slug, dryRun: false, export: backup }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => restoreBakeryFromBackup(store, owner, { confirm: 'wrong-slug', dryRun: false, export: backup }),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => restoreBakeryFromBackup(store, owner, { confirm: first.bakery.storefront.slug, dryRun: false, export: otherBackup }),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => restoreBakeryFromBackup(store, otherOwner, { confirm: second.bakery.storefront.slug, dryRun: false, export: backup }),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => restoreBakeryFromBackup(store, owner, { confirm: first.bakery.storefront.slug, dryRun: false, export: backup }, second.bakery.id),
    WorkspaceForbiddenError
  )

  const preview = await previewBakeryRestore(store, owner, { confirm: '', dryRun: true, export: withSecrets })
  assert.equal(preview.secretsIgnored.includes('password'), true)
  assert.equal(preview.secretsIgnored.includes('sessionToken'), true)
  const restored = await restoreBakeryFromBackup(store, owner, {
    confirm: first.bakery.storefront.slug,
    dryRun: false,
    export: withSecrets,
  })
  const after = await exportBakeryBackup(store, owner)
  assert.equal(restored.bakeryId, first.bakery.id)
  assert.equal(JSON.stringify(after).includes('nope'), false)
  assert.equal(JSON.stringify(after).includes('sessionToken'), false)
  assert.equal((await getWorkspaceSnapshot(store, otherOwner))?.bakery.id, second.bakery.id)
})
