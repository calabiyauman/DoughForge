import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import {
  addCatalogItem,
  addIngredient,
  applyWebsiteImport,
  completeOnboarding,
  createPublicShopRequest,
  deleteBakeryTenant,
  exportBakeryBackup,
  applyAiContextImport,
  getBakeryAdsSettings,
  getBakeryAiContextPack,
  getBakeryReport,
  getBakerySupportView,
  getProductionList,
  getPublicBakeryAdsTags,
  previewBakeryRestore,
  getPublicBakerySite,
  getPublicStorefront,
  getWorkspaceSnapshot,
  listBakeryAnalytics,
  listBakeryAdSpend,
  listInvoices,
  listLocationCapacities,
  listShopRequests,
  recordBakeryAdSpend,
  recordInvoiceDeposit,
  recordPublicAnalyticsEvent,
  saveRecipe,
  updateCatalogLocationCapacities,
  updateIngredient,
  updateBakeryAdsSettings,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import {
  parseAdSpendInput,
  parseAiContextImportInput,
  parseBakeryAdsInput,
  parseIngredientInput,
  parsePublicAnalyticsIntake,
  parseRecipeInput,
  parseShopRequestInput,
} from '../lib/workspace/validation'
import { getWorkspaceHealth } from '../lib/workspace/health'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }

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

test('logged-out callers cannot read or write tenant workspace records', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)

  await assert.rejects(() => getWorkspaceSnapshot(store, null), WorkspaceAuthError)
  await assert.rejects(() => exportBakeryBackup(store, null), WorkspaceAuthError)
  await assert.rejects(() => listBakeryAnalytics(store, null), WorkspaceAuthError)
  await assert.rejects(() => getBakeryReport(store, null), WorkspaceAuthError)
  await assert.rejects(
    () => getBakerySupportView(store, null, {
      ok: true,
      configured: true,
      mongo: 'ok',
      missing: [],
      killSwitch: { defaultSafe: true, disabled: [] },
      analyticsIntake: 'open',
      analyticsRetentionDays: 90,
      publicDemoShop: 'available',
      exportMode: 'on-demand',
      restoreMode: 'local',
    }),
    WorkspaceAuthError
  )
  await assert.rejects(() => listLocationCapacities(store, null), WorkspaceAuthError)
  await assert.rejects(() => getBakeryAdsSettings(store, null), WorkspaceAuthError)
  await assert.rejects(() => listBakeryAdSpend(store, null), WorkspaceAuthError)
  await assert.rejects(() => getBakeryAiContextPack(store, null), WorkspaceAuthError)
  await assert.rejects(() => listShopRequests(store, null), WorkspaceAuthError)
  await assert.rejects(() => listInvoices(store, null), WorkspaceAuthError)
  await assert.rejects(() => getProductionList(store, null, later(3)), WorkspaceAuthError)
  await assert.rejects(() => deleteBakeryTenant(store, null, { confirm: first.bakery.storefront.slug }), WorkspaceAuthError)
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, null, 'forged-item', { [first.locations[0]?.id ?? 'loc']: 1 }),
    WorkspaceAuthError
  )
  await assert.rejects(
    () => addIngredient(store, null, parseIngredientInput({ name: 'Flour', unit: 'g', onHandQuantity: 10 })),
    WorkspaceAuthError
  )
})

test('isolation review holds across newer bakery slices', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-isolation',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const johnsonburg = first.locations[0]
  const kane = first.locations[1]
  assert.ok(johnsonburg)
  assert.ok(kane)
  const item = await addCatalogItem(store, owner, {
    name: 'Isolation cake',
    priceCents: 1200,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 2,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  await updateCatalogLocationCapacities(store, owner, item.id, {
    [johnsonburg.id]: 2,
    [kane.id]: 1,
  })
  const flour = await addIngredient(store, owner, parseIngredientInput({
    name: 'SECRET FLOUR',
    unit: 'g',
    onHandQuantity: 500,
  }))
  await saveRecipe(store, owner, parseRecipeInput({
    catalogItemId: item.id,
    yieldQuantity: 1,
    notes: '',
    ingredients: [{ ingredientId: flour.id, quantity: 200 }],
  }))
  const otherItem = await addCatalogItem(store, otherOwner, {
    name: 'Other loaf',
    priceCents: 800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 0,
    listedOnShop: true,
  })

  const preferredDate = later(4)
  const reserved = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 2, johnsonburg.id, 'hold@example.test', preferredDate)
  )
  const waitlisted = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, johnsonburg.id, 'wait@example.test', preferredDate)
  )
  await updateShopRequestStatus(store, owner, reserved.id, 'confirmed')
  await recordPublicAnalyticsEvent(store, parsePublicAnalyticsIntake({
    name: 'page_view',
    path: `/shop/${first.bakery.storefront.slug}`,
    surface: 'shop',
    slug: first.bakery.storefront.slug,
  }), null)
  await updateBakeryAdsSettings(store, owner, parseBakeryAdsInput({
    metaPixelId: '1234567890',
    googleAdsId: 'AW-123456789',
    googleConversionLabel: 'order_complete',
  }))
  await recordBakeryAdSpend(store, owner, parseAdSpendInput({
    amountCents: 1800,
    spentOn: later(0),
    platform: 'meta',
    note: 'SECRET AD SPEND',
  }))
  await applyAiContextImport(store, owner, parseAiContextImportInput({
    text: 'SECRET AI CONTEXT cinnamon rolls for $4.',
  }))

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const site = await getPublicBakerySite(store, first.bakery.storefront.slug)
  const shopPayload = JSON.stringify(shop)
  const sitePayload = JSON.stringify(site)
  assert.equal(waitlisted.status, 'waitlisted')
  assert.equal(shopPayload.includes(first.bakery.id), false)
  assert.equal(shopPayload.includes('SECRET FLOUR'), false)
  assert.equal(shopPayload.includes('dailyCapacity'), false)
  assert.equal(shopPayload.includes('locationCapacities'), false)
  assert.equal(shopPayload.includes('1234567890'), false)
  assert.equal(shopPayload.includes('AW-123456789'), false)
  assert.equal(shopPayload.includes('SECRET AD SPEND'), false)
  assert.equal(shopPayload.includes('SECRET AI CONTEXT'), false)
  assert.equal(sitePayload.includes(first.bakery.id), false)
  assert.equal(sitePayload.includes('SECRET FLOUR'), false)
  assert.equal(sitePayload.includes('1234567890'), false)
  assert.equal(shop.catalog.some((entry) => entry.name === 'Other loaf'), false)
  assert.equal((await getPublicBakeryAdsTags(store, first.bakery.storefront.slug, 'shop')).metaPixelId, '1234567890')
  assert.equal((await getPublicBakeryAdsTags(store, second.bakery.storefront.slug, 'shop')).metaPixelId, '')

  const ownerExport = await exportBakeryBackup(store, owner)
  const serializedExport = JSON.stringify(ownerExport)
  assert.equal(ownerExport.waitlists[0]?.email, 'wait@example.test')
  assert.equal(ownerExport.invoices.length, 1)
  assert.equal(ownerExport.ingredients.some((ingredient) => ingredient.name === 'SECRET FLOUR'), true)
  assert.equal(ownerExport.analytics.summary.counts.page_view, 1)
  assert.equal(ownerExport.ads.metaPixelId, '1234567890')
  assert.equal(ownerExport.adSpend[0]?.amountCents, 1800)
  assert.equal(ownerExport.aiContext.conversationCount, 1)
  assert.equal(serializedExport.includes(second.bakery.id), false)
  assert.equal(serializedExport.includes('Other loaf'), false)

  const ownerAnalytics = await listBakeryAnalytics(store, owner)
  const otherAnalytics = await listBakeryAnalytics(store, otherOwner)
  assert.equal(ownerAnalytics.counts.page_view, 1)
  assert.equal(otherAnalytics.counts.page_view, 0)
  assert.equal((await listShopRequests(store, otherOwner)).length, 0)
  assert.equal((await listInvoices(store, otherOwner)).length, 0)
  assert.equal((await getWorkspaceSnapshot(store, otherOwner))?.ingredients.length, 0)
  assert.equal((await listLocationCapacities(store, employee, first.bakery.id))[0]?.locations.length, 2)

  await assert.rejects(() => getWorkspaceSnapshot(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getWorkspaceSnapshot(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => exportBakeryBackup(store, employee, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => exportBakeryBackup(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => listBakeryAnalytics(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryReport(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryReport(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  assert.equal((await getBakeryReport(store, employee, first.bakery.id)).lostOrders.waitlistedNeverConfirmedCount, 1)
  assert.equal((await getBakeryAdsSettings(store, employee, first.bakery.id)).metaPixelId, '1234567890')
  assert.equal((await listBakeryAdSpend(store, otherOwner)).length, 0)
  await assert.rejects(
    () => updateBakeryAdsSettings(store, employee, parseBakeryAdsInput({ metaPixelId: '9999999999' }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(() => getBakeryAdsSettings(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => listBakeryAdSpend(store, owner, second.bakery.id), WorkspaceForbiddenError)
  assert.equal((await getBakeryAiContextPack(store, employee, first.bakery.id)).conversationCount, 1)
  assert.equal((await getBakeryAiContextPack(store, otherOwner)).conversationCount, 0)
  await assert.rejects(() => getBakeryAiContextPack(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => applyAiContextImport(store, employee, parseAiContextImportInput({ text: 'employee notes' }), first.bakery.id),
    WorkspaceForbiddenError
  )
  const health = await getWorkspaceHealth(async () => undefined, {
    MONGODB_URI: 'mongodb://127.0.0.1:27017',
    MONGODB_DB: 'doughforge',
    BETTER_AUTH_SECRET: '12345678901234567890123456789012',
  })
  const ownerSupport = await getBakerySupportView(store, owner, health)
  const otherSupport = await getBakerySupportView(store, otherOwner, health)
  assert.equal(ownerSupport.bakeryName, 'Kay & Rose')
  assert.equal(otherSupport.bakeryName, 'Other Bakery')
  assert.equal(JSON.stringify(otherSupport).includes('Isolation cake'), false)
  assert.equal(JSON.stringify(ownerSupport).includes(first.bakery.id), false)
  await assert.rejects(() => getBakerySupportView(store, owner, health, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakerySupportView(store, otherOwner, health, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => previewBakeryRestore(store, otherOwner, { dryRun: true, confirm: first.bakery.storefront.slug, export: ownerExport }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(() => listLocationCapacities(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, otherOwner, item.id, { [johnsonburg.id]: 9 }),
    WorkspaceNotFoundError
  )
  await assert.rejects(
    () => updateCatalogLocationCapacities(store, owner, 'forged-item-id', { [johnsonburg.id]: 1 }),
    WorkspaceNotFoundError
  )
  await assert.rejects(
    () => updateIngredient(store, otherOwner, flour.id, parseIngredientInput({ name: 'Hijack', unit: 'g', onHandQuantity: 1 })),
    WorkspaceNotFoundError
  )
  await assert.rejects(() => updateShopRequestStatus(store, otherOwner, reserved.id, 'declined'), WorkspaceNotFoundError)
  await assert.rejects(() => updateShopRequestStatus(store, owner, 'forged-request-id', 'declined'), WorkspaceNotFoundError)
  const invoiceId = ownerExport.invoices[0]?.id
  assert.ok(invoiceId)
  await assert.rejects(() => recordInvoiceDeposit(store, otherOwner, invoiceId, 100), WorkspaceNotFoundError)
  await assert.rejects(() => recordInvoiceDeposit(store, owner, 'forged-invoice-id', 100), WorkspaceNotFoundError)
  await assert.rejects(() => getProductionList(store, otherOwner, preferredDate, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => applyWebsiteImport(store, otherOwner, { url: '', html: '<html><title>Other</title></html>' }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => createPublicShopRequest(
      store,
      first.bakery.storefront.slug,
      requestBody(otherItem.id, 1, johnsonburg.id, 'foreign@example.test', preferredDate)
    ),
    WorkspaceValidationError
  )
})

test('bakery deletion stays tenant-scoped and leaves the other bakery readable', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  await addCatalogItem(store, otherOwner, {
    name: 'Kept loaf',
    priceCents: 700,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 12,
    listedOnShop: true,
  })

  await assert.rejects(
    () => deleteBakeryTenant(store, owner, { confirm: first.bakery.storefront.slug }, second.bakery.id),
    WorkspaceForbiddenError
  )
  await deleteBakeryTenant(store, owner, { confirm: first.bakery.storefront.slug })

  await assert.rejects(() => getPublicStorefront(store, first.bakery.storefront.slug), WorkspaceNotFoundError)
  await assert.rejects(() => getPublicBakerySite(store, first.bakery.storefront.slug), WorkspaceNotFoundError)
  assert.equal(await store.getBakery(first.bakery.id), null)
  const remaining = await getWorkspaceSnapshot(store, otherOwner)
  assert.equal(remaining?.bakery.id, second.bakery.id)
  assert.equal(remaining?.catalog[0]?.name, 'Kept loaf')
  assert.equal((await getPublicStorefront(store, second.bakery.storefront.slug)).catalog[0]?.name, 'Kept loaf')
})
