import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import {
  ANALYTICS_RETENTION_DAYS,
  DEFAULT_MARKETING_CONSENT,
  marketingPixelsEnabled,
  normalizeMarketingConsent,
  publicPagesSetAdvertisingCookies,
} from '../lib/workspace/analytics'
import { roleAllows } from '../lib/workspace/authorization'
import {
  addCatalogItem,
  addIngredient,
  completeOnboarding,
  createPublicShopRequest,
  deleteBakeryTenant,
  exportBakeryBackup,
  getPublicStorefront,
  getWorkspaceSnapshot,
  listBakeryAnalytics,
  recordPublicAnalyticsEvent,
  saveRecipe,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import {
  parseBakeryDeletionInput,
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

test('privacy export includes tenant operational records and omits other bakeries and secrets', async () => {
  const store = new MemoryWorkspaceStore()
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

  const item = await addCatalogItem(store, owner, {
    name: 'Cinnamon rolls',
    priceCents: 400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 1,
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
  const waitlisted = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, first.locations[0].id, 'wait@example.test')
  )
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

  const ownerExport = await exportBakeryBackup(store, owner)
  const managerExport = await exportBakeryBackup(store, manager, first.bakery.id)
  const serialized = JSON.stringify(ownerExport)

  assert.equal(waitlisted.status, 'waitlisted')
  assert.equal(ownerExport.catalog[0]?.name, 'Cinnamon rolls')
  assert.equal(ownerExport.requests.some((request) => request.email === 'alex@example.test'), true)
  assert.equal(ownerExport.waitlists[0]?.email, 'wait@example.test')
  assert.equal(ownerExport.invoices.length, 1)
  assert.equal(ownerExport.deposits[0]?.invoiceId, ownerExport.invoices[0]?.id)
  assert.equal(ownerExport.recipes[0]?.catalogItemId, item.id)
  assert.equal(ownerExport.ingredients[0]?.name, 'Flour')
  assert.equal(ownerExport.siteSettings.slug, first.bakery.storefront.slug)
  assert.equal(ownerExport.analytics.summary.counts.page_view, 1)
  assert.equal(ownerExport.analytics.events.some((event) => event.name === 'page_view'), true)
  assert.equal(ownerExport.retentionDays, ANALYTICS_RETENTION_DAYS)
  assert.equal(managerExport.catalog[0]?.name, 'Cinnamon rolls')
  assert.equal(serialized.includes(second.bakery.id), false)
  assert.equal(serialized.includes('Secret loaf'), false)
  assert.equal(serialized.includes('BETTER_AUTH_SECRET'), false)
  assert.equal(serialized.includes('sessionToken'), false)
  assert.equal(serialized.includes('password'), false)

  await assert.rejects(() => exportBakeryBackup(store, employee, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => exportBakeryBackup(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => exportBakeryBackup(store, null), WorkspaceAuthError)
})

test('owner deletion requires confirmation and never removes another bakery', async () => {
  const store = new MemoryWorkspaceStore()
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
  const item = await addCatalogItem(store, owner, {
    name: 'Cinnamon rolls',
    priceCents: 400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 8,
    leadTimeHours: 18,
  })
  await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(item.id, 1, first.locations[0].id)
  )
  await addCatalogItem(store, otherOwner, {
    name: 'Other rolls',
    priceCents: 500,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 8,
    leadTimeHours: 18,
  })

  assert.throws(() => parseBakeryDeletionInput({}), WorkspaceValidationError)
  await assert.rejects(() => deleteBakeryTenant(store, null, { confirm: first.bakery.storefront.slug }), WorkspaceAuthError)
  await assert.rejects(
    () => deleteBakeryTenant(store, employee, { confirm: first.bakery.storefront.slug }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => deleteBakeryTenant(store, manager, { confirm: first.bakery.storefront.slug }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => deleteBakeryTenant(store, owner, { confirm: first.bakery.storefront.slug }, second.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => deleteBakeryTenant(store, owner, { confirm: 'wrong-slug' }),
    WorkspaceValidationError
  )
  assert.equal(roleAllows('owner', 'delete-bakery'), true)
  assert.equal(roleAllows('manager', 'delete-bakery'), false)
  assert.equal(roleAllows('employee', 'delete-bakery'), false)

  const deleted = await deleteBakeryTenant(store, owner, { confirm: first.bakery.storefront.slug })
  assert.equal(deleted.deleted, true)
  assert.equal(deleted.accountsKept, true)
  assert.equal(deleted.membershipsRemoved, 3)
  assert.equal(await store.getBakery(first.bakery.id), null)
  assert.equal(await store.findMembership(owner.userId, first.bakery.id), null)
  assert.equal((await store.listCatalog(first.bakery.id)).length, 0)
  assert.equal((await store.listRequests(first.bakery.id)).length, 0)
  assert.equal((await store.listBakeryAnalyticsEvents(first.bakery.id)).length, 0)
  await assert.rejects(() => getPublicStorefront(store, first.bakery.storefront.slug), WorkspaceNotFoundError)
  assert.equal(await getWorkspaceSnapshot(store, owner), null)

  const remaining = await getWorkspaceSnapshot(store, otherOwner)
  assert.equal(remaining?.bakery.id, second.bakery.id)
  assert.equal(remaining?.catalog[0]?.name, 'Other rolls')
  assert.equal((await getPublicStorefront(store, second.bakery.storefront.slug)).catalog[0]?.name, 'Other rolls')
})

test('analytics retention drops events older than the local window', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const recentAt = new Date().toISOString()
  const expiredAt = new Date(Date.now() - (ANALYTICS_RETENTION_DAYS + 1) * 86400000).toISOString()

  await store.createAnalyticsEvent({
    id: 'recent-event',
    bakeryId: snapshot.bakery.id,
    name: 'page_view',
    path: `/shop/${snapshot.bakery.storefront.slug}`,
    surface: 'shop',
    createdAt: recentAt,
  })
  await store.createAnalyticsEvent({
    id: 'expired-event',
    bakeryId: snapshot.bakery.id,
    name: 'page_view',
    path: `/shop/${snapshot.bakery.storefront.slug}`,
    surface: 'shop',
    createdAt: expiredAt,
  })
  await store.createAnalyticsEvent({
    id: 'expired-platform',
    bakeryId: null,
    name: 'page_view',
    path: '/',
    surface: 'doughforge',
    createdAt: expiredAt,
  })

  const bakeryEvents = await store.listBakeryAnalyticsEvents(snapshot.bakery.id)
  const platformEvents = await store.listPlatformAnalyticsEvents()
  const ownerView = await listBakeryAnalytics(store, owner)
  const backup = await exportBakeryBackup(store, owner)

  assert.equal(bakeryEvents.some((event) => event.id === 'recent-event'), true)
  assert.equal(bakeryEvents.some((event) => event.id === 'expired-event'), false)
  assert.equal(platformEvents.some((event) => event.id === 'expired-platform'), false)
  assert.equal(ownerView.counts.page_view, 1)
  assert.equal(backup.analytics.events.some((event) => event.createdAt === expiredAt), false)
})

test('marketing consent defaults to denied and public pages stay fail-closed', () => {
  const root = path.join(__dirname, '..')
  const layout = readFileSync(path.join(root, 'app/layout.tsx'), 'utf8')
  const banner = readFileSync(path.join(root, 'components/analytics/MarketingConsentBanner.tsx'), 'utf8')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const shop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const beacon = readFileSync(path.join(root, 'components/analytics/FirstPartyAnalyticsBeacon.tsx'), 'utf8')

  assert.equal(DEFAULT_MARKETING_CONSENT, 'denied')
  assert.equal(normalizeMarketingConsent(undefined), 'denied')
  assert.equal(normalizeMarketingConsent('denied'), 'denied')
  assert.equal(normalizeMarketingConsent('granted'), 'granted')
  assert.equal(marketingPixelsEnabled(), false)
  assert.equal(marketingPixelsEnabled(undefined), false)
  assert.equal(marketingPixelsEnabled('denied'), false)
  assert.equal(marketingPixelsEnabled('granted'), true)
  assert.equal(publicPagesSetAdvertisingCookies(), false)

  assert.doesNotMatch(layout, /MarketingConsentBanner/)
  const tags = readFileSync(path.join(root, 'components/analytics/BakeryAdsTags.tsx'), 'utf8')
  assert.match(tags, /if\(!bakeryAdsAreConfigured\(tags\)\)return null/)
  assert.match(tags, /MARKETING_CONSENT_STORAGE_KEY,slug,tags.metaPixelId,tags.googleAdsId/)
  assert.match(tags, /<MarketingConsentBanner/)
  assert.match(banner, /DEFAULT_MARKETING_CONSENT/)
  assert.match(banner, /localStorage/)
  assert.doesNotMatch(banner, /document\.cookie/)
  assert.doesNotMatch(home, /facebook\.net|googletagmanager|gtag\(|fbq\(/)
  assert.doesNotMatch(shop, /facebook\.net|googletagmanager|gtag\(|fbq\(/)
  assert.doesNotMatch(beacon, /document\.cookie|facebook\.net|googletagmanager|gtag\(|fbq\(/)
})
