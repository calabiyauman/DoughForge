import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { depositDueCents } from '../lib/workspace/invoices'
import {
  addCatalogItem,
  completeOnboarding,
  createPublicShopRequest,
  getProductionList,
  getWorkspaceSnapshot,
  listInvoices,
  recordInvoiceDeposit,
  updateShopRequestStatus,
  updateStorefrontSettings,
} from '../lib/workspace/service'
import {
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseInvoiceDepositInput, parseShopRequestInput, parseStorefrontInput } from '../lib/workspace/validation'
import type { StorefrontSettings, WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function storefrontInput(settings: StorefrontSettings, depositPercent = settings.depositPercent) {
  return {
    enabled: settings.enabled,
    headline: settings.headline,
    intro: settings.intro,
    banner: settings.banner,
    earliestRequestDate: settings.earliestRequestDate,
    pickupNote: settings.pickupNote,
    deliveryNote: settings.deliveryNote,
    deliveryFeeCents: settings.deliveryFeeCents,
    freeDeliveryOverCents: settings.freeDeliveryOverCents,
    depositPercent,
    replyNote: settings.replyNote,
  }
}

function requestBody(catalogItemId: string, quantity: number, email: string, preferredDate: string, locationId: string) {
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

test('over-capacity shop requests waitlist without reserving daily capacity', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, owner, {
    name: 'Waitlist cake',
    priceCents: 2000,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 5,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const preferredDate = later(4)

  const accepted = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 5, 'first@example.test', preferredDate, first.locations[0].id))
  assert.equal(accepted.status, 'requested')

  const waitlisted = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 2, 'wait@example.test', preferredDate, first.locations[0].id))
  assert.equal(waitlisted.status, 'waitlisted')

  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 2, 'wait@example.test', preferredDate, first.locations[0].id)),
    WorkspaceValidationError
  )

  await assert.rejects(() => updateShopRequestStatus(store, owner, waitlisted.id, 'requested'), WorkspaceValidationError)

  const production = await getProductionList(store, owner, preferredDate)
  assert.equal(production.orders.length, 0)

  await updateShopRequestStatus(store, owner, accepted.id, 'declined')
  const snapshot = await getWorkspaceSnapshot(store, owner)
  const promoted = snapshot?.requests.find((request) => request.id === waitlisted.id)
  assert.equal(promoted?.status, 'requested')

  const extra = await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 4, 'extra@example.test', preferredDate, first.locations[0].id))
  assert.equal(extra.status, 'waitlisted')
})

test('confirming a request creates a local invoice and recording a deposit does not charge', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  assert.equal(first.bakery.storefront.depositPercent, 0)
  assert.equal(first.invoices.length, 0)

  store.seedMembership({
    id: 'membership-manager-invoices',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-employee-invoices',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })

  await updateStorefrontSettings(store, owner, storefrontInput(first.bakery.storefront, 50))
  const item = await addCatalogItem(store, owner, {
    name: 'Invoice cake',
    priceCents: 1000,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 10,
    leadTimeHours: 0,
    listedOnShop: true,
  })

  const request = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, 'invoice@example.test', later(3), first.locations[0].id)
  )
  await updateShopRequestStatus(store, manager, request.id, 'confirmed')

  const invoices = await listInvoices(store, employee)
  assert.equal(invoices.length, 1)
  const invoice = invoices[0]
  assert.ok(invoice)
  assert.equal(invoice.requestId, request.id)
  assert.equal(invoice.totalCents, 2000)
  assert.equal(invoice.depositPercent, 50)
  assert.equal(invoice.depositDueCents, 1000)
  assert.equal(invoice.depositRecordedCents, 0)
  assert.equal(invoice.balanceDueCents, 2000)
  assert.equal(invoice.status, 'open')
  assert.match(invoice.note, /does not charge/)

  await assert.rejects(() => recordInvoiceDeposit(store, employee, invoice.id, 1000), WorkspaceForbiddenError)
  await assert.rejects(() => recordInvoiceDeposit(store, otherOwner, invoice.id, 1000), WorkspaceNotFoundError)
  await assert.rejects(() => recordInvoiceDeposit(store, owner, invoice.id, 3000), WorkspaceValidationError)

  const deposited = await recordInvoiceDeposit(store, owner, invoice.id, 1000)
  assert.equal(deposited.status, 'deposit_recorded')
  assert.equal(deposited.depositRecordedCents, 1000)
  assert.equal(deposited.balanceDueCents, 1000)

  const paid = await recordInvoiceDeposit(store, manager, invoice.id, 1000)
  assert.equal(paid.status, 'recorded_paid')
  assert.equal(paid.balanceDueCents, 0)

  await updateShopRequestStatus(store, owner, request.id, 'declined')
  const voided = await listInvoices(store, owner)
  assert.equal(voided[0]?.status, 'void')
  await assert.rejects(() => recordInvoiceDeposit(store, owner, invoice.id, 100), WorkspaceValidationError)

  const snapshot = await getWorkspaceSnapshot(store, owner)
  assert.equal(snapshot?.invoices[0]?.status, 'void')
  assert.equal(JSON.stringify(await listInvoices(store, otherOwner)).includes(request.id), false)
})

test('invoice helpers round deposit due and parse recorded amounts', () => {
  assert.equal(depositDueCents(1999, 50), 1000)
  assert.equal(depositDueCents(2000, 0), 0)
  assert.equal(parseInvoiceDepositInput({ amountCents: 250 }).amountCents, 250)
  assert.throws(() => parseInvoiceDepositInput({ amountCents: 0 }), WorkspaceValidationError)
  assert.equal(parseStorefrontInput({ headline: 'Holiday shop' }).depositPercent, 0)
  assert.throws(() => parseStorefrontInput({ headline: 'Holiday shop', depositPercent: 101 }), WorkspaceValidationError)
})
