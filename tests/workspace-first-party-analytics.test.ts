import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { PUBLIC_ANALYTICS_ACK, marketingPixelsEnabled, summarizeBakeryAnalytics } from '../lib/workspace/analytics'
import {
  completeOnboarding,
  createPublicShopRequest,
  generateCampaignDraft,
  getPublicStorefront,
  listBakeryAnalytics,
  recordPublicAnalyticsEvent,
  recordSignupAnalyticsEvent,
  saveCampaignDraft,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { isWorkspaceConfigured } from '../lib/workspace/config'
import { parsePublicAnalyticsIntake, parseShopRequestInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function requestBody(catalogItemId: string, locationId: string) {
  return parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '555-0100',
    fulfillment: 'pickup',
    preferredDate: later(5),
    locationId,
    notes: 'No nuts',
    items: [{ catalogItemId, quantity: 1 }],
  })
}

test('first-party events stay local, bakery-scoped, and readable by bakery members', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-manager',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })

  await saveCampaignDraft(store, owner, { title: 'Saturday rolls', detail: 'Pickup after 9.' })
  const rolls = first.catalog.find((item) => item.name === 'Cinnamon rolls')
  assert.ok(rolls)
  await generateCampaignDraft(store, owner, { catalogItemId: rolls.id, ownerNote: 'Weekend pickup.' })
  await recordPublicAnalyticsEvent(store, {
    name: 'page_view',
    path: `/shop/${first.bakery.storefront.slug}`,
    surface: 'shop',
    slug: first.bakery.storefront.slug,
  }, null)
  await recordPublicAnalyticsEvent(store, {
    name: 'page_view',
    path: `/site/${first.bakery.storefront.slug}`,
    surface: 'site',
    slug: first.bakery.storefront.slug,
  }, null)
  await recordPublicAnalyticsEvent(store, {
    name: 'page_view',
    path: '/workspace',
    surface: 'workspace',
    slug: '',
  }, owner)
  await recordSignupAnalyticsEvent(store)
  await recordPublicAnalyticsEvent(store, {
    name: 'page_view',
    path: '/',
    surface: 'doughforge',
    slug: '',
  }, null)

  const request = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(rolls.id, first.locations[0].id)
  )
  await updateShopRequestStatus(store, owner, request.id, 'confirmed')
  await updateShopRequestStatus(store, owner, request.id, 'ready')
  await updateShopRequestStatus(store, owner, request.id, 'completed')

  const ownerView = await listBakeryAnalytics(store, owner)
  const managerView = await listBakeryAnalytics(store, manager, first.bakery.id)
  const employeeView = await listBakeryAnalytics(store, employee, first.bakery.id)
  const otherView = await listBakeryAnalytics(store, otherOwner)

  assert.equal(ownerView.counts.onboarding_complete, 1)
  assert.equal(ownerView.counts.campaign_draft_saved, 2)
  assert.equal(ownerView.counts.page_view, 3)
  assert.equal(ownerView.counts.order_started, 1)
  assert.equal(ownerView.counts.order_completed, 1)
  assert.equal(ownerView.counts.signup, 0)
  assert.equal(managerView.counts.order_completed, 1)
  assert.equal(employeeView.counts.campaign_draft_saved, 2)
  assert.equal(otherView.counts.page_view, 0)
  assert.equal(otherView.counts.order_started, 0)
  assert.equal(second.bakery.id === first.bakery.id, false)

  const platform = await store.listPlatformAnalyticsEvents()
  assert.equal(platform.some((event) => event.name === 'signup'), true)
  assert.equal(platform.some((event) => event.name === 'page_view' && event.path === '/'), true)
  assert.equal(platform.every((event) => event.bakeryId == null), true)

  const serialized = JSON.stringify({ ownerView, ack: PUBLIC_ANALYTICS_ACK })
  assert.equal(serialized.includes(first.bakery.id), false)
  assert.equal(serialized.includes('alex@example.test'), false)
  assert.equal(serialized.includes('owner@example.test'), false)
  assert.equal(serialized.includes('Flour'), false)
})

test('public intake records page views and hides bakery internals', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const input = parsePublicAnalyticsIntake({
    name: 'page_view',
    path: `/shop/${snapshot.bakery.storefront.slug}`,
    surface: 'shop',
    slug: snapshot.bakery.storefront.slug,
    bakeryId: snapshot.bakery.id,
    email: 'alex@example.test',
  })
  await recordPublicAnalyticsEvent(store, input, null)
  await recordPublicAnalyticsEvent(store, parsePublicAnalyticsIntake({
    name: 'page_view',
    path: '/shop/unknown-bakery-slug',
    surface: 'shop',
    slug: 'unknown-bakery-slug',
  }), null)

  const bakeryEvents = await store.listBakeryAnalyticsEvents(snapshot.bakery.id)
  const platformEvents = await store.listPlatformAnalyticsEvents()
  const ack = JSON.stringify(PUBLIC_ANALYTICS_ACK)
  assert.equal(bakeryEvents.some((event) => event.name === 'page_view' && event.path === `/shop/${snapshot.bakery.storefront.slug}`), true)
  assert.equal(platformEvents.some((event) => event.path === '/shop/unknown-bakery-slug'), true)
  assert.equal(ack.includes(snapshot.bakery.id), false)
  assert.equal(ack.includes('alex@example.test'), false)
  assert.deepEqual(PUBLIC_ANALYTICS_ACK, { recorded: true })

  const shop = await getPublicStorefront(store, snapshot.bakery.storefront.slug)
  assert.equal(JSON.stringify(shop).includes(snapshot.bakery.id), false)
})

test('public intake cannot forge server events or leak tenant access', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })

  await assert.rejects(() => listBakeryAnalytics(store, null), WorkspaceAuthError)
  await assert.rejects(() => listBakeryAnalytics(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(
    () => recordPublicAnalyticsEvent(store, parsePublicAnalyticsIntake({
      name: 'signup',
      path: '/sign-up',
      surface: 'doughforge',
    }), null),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => recordPublicAnalyticsEvent(store, parsePublicAnalyticsIntake({
      name: 'order_completed',
      path: `/shop/${first.bakery.storefront.slug}`,
      surface: 'shop',
      slug: first.bakery.storefront.slug,
    }), owner),
    WorkspaceValidationError
  )
  assert.throws(() => parsePublicAnalyticsIntake({ name: 'page_view', path: 'https://evil.example', surface: 'shop' }), WorkspaceValidationError)
  assert.throws(() => parsePublicAnalyticsIntake({ name: 'pixel', path: '/', surface: 'doughforge' }), WorkspaceValidationError)
})

test('marketing pixels fail closed without a local consent flag', () => {
  assert.equal(marketingPixelsEnabled(), false)
  assert.equal(marketingPixelsEnabled(undefined), false)
  assert.equal(marketingPixelsEnabled('denied'), false)
  assert.equal(marketingPixelsEnabled('granted'), true)
  assert.equal(isWorkspaceConfigured({ MONGODB_URI: '', MONGODB_DB: 'doughforge' }), false)
  assert.equal(summarizeBakeryAnalytics([]).counts.page_view, 0)
})

test('public pages record first-party views and do not add third-party tags', () => {
  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const shop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const analyticsRoute = readFileSync(path.join(root, 'app/api/analytics/events/route.ts'), 'utf8')
  const intake = readFileSync(path.join(root, 'components/analytics/FirstPartyAnalyticsBeacon.tsx'), 'utf8')

  assert.match(home, /FirstPartyAnalyticsBeacon/)
  assert.match(shop, /FirstPartyAnalyticsBeacon/)
  assert.match(analyticsRoute, /isWorkspaceConfigured/)
  assert.match(analyticsRoute, /PUBLIC_ANALYTICS_ACK/)
  assert.doesNotMatch(home, /facebook\.net|googletagmanager|gtag\(|fbq\(/)
  assert.doesNotMatch(intake, /facebook\.net|googletagmanager|gtag\(|fbq\(/)
})
