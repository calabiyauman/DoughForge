import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import {
  approveCampaignDraft,
  completeOnboarding,
  createPublicShopRequest,
  getProductionList,
  getPublicStorefront,
  saveCampaignDraft,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import { parseProductionDate, parseShopRequestInput } from '../lib/workspace/validation'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '../lib/workspace/errors'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

test('owners can approve drafts, employees cannot, and approval does not leave the bakery', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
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

  const draft = await saveCampaignDraft(store, employee, { title: 'Weekend rolls', detail: 'Use the catalog photo.' })
  assert.equal(draft.status, 'draft')
  await assert.rejects(() => approveCampaignDraft(store, employee, draft.id), WorkspaceForbiddenError)

  const approved = await approveCampaignDraft(store, manager, draft.id)
  assert.equal(approved.status, 'approved')

  const edited = await saveCampaignDraft(store, owner, { title: 'Weekend rolls', detail: 'Updated copy.' }, { campaignId: draft.id })
  assert.equal(edited.status, 'draft')

  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  await assert.rejects(() => approveCampaignDraft(store, otherOwner, draft.id), WorkspaceNotFoundError)
})

test('request status moves through confirm, ready, and completed, and production lists stay tenant-scoped', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  const item = first.catalog[0]
  assert.ok(item)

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

  await assert.rejects(() => updateShopRequestStatus(store, owner, request.id, 'ready'), WorkspaceValidationError)
  const confirmed = await updateShopRequestStatus(store, owner, request.id, 'confirmed')
  assert.equal(confirmed.status, 'confirmed')

  const listed = await getProductionList(store, owner, preferredDate)
  assert.equal(listed.items[0]?.quantity, 2)
  assert.equal(listed.orders[0]?.customerName, 'Alex Baker')
  assert.equal(listed.missingRecipes.includes(item.name), true)
  assert.equal(listed.ingredients.length, 0)

  const otherList = await getProductionList(store, otherOwner, preferredDate)
  assert.equal(otherList.orders.length, 0)

  const ready = await updateShopRequestStatus(store, owner, request.id, 'ready')
  assert.equal(ready.status, 'ready')
  const stillListed = await getProductionList(store, owner, preferredDate)
  assert.equal(stillListed.orders[0]?.status, 'ready')

  const completed = await updateShopRequestStatus(store, owner, request.id, 'completed')
  assert.equal(completed.status, 'completed')
  const afterPickup = await getProductionList(store, owner, preferredDate)
  assert.equal(afterPickup.orders.length, 0)

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(JSON.stringify(shop).includes('Alex Baker'), false)
  assert.throws(() => parseProductionDate('2026-02-31'), WorkspaceValidationError)
})
