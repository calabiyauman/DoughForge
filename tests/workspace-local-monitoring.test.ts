import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { roleAllows } from '../lib/workspace/authorization'
import { ANALYTICS_RETENTION_DAYS } from '../lib/workspace/analytics'
import {
  getWorkspaceHealth,
  workspaceHealthOmitsSecrets,
} from '../lib/workspace/health'
import { buildBakerySupportView } from '../lib/workspace/support'
import {
  addCatalogItem,
  completeOnboarding,
  createPublicShopRequest,
  getBakerySupportView,
  getPublicStorefront,
  getWorkspaceSnapshot,
  updateBakerySiteSettings,
  updateStorefrontSettings,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
} from '../lib/workspace/errors'
import { parseShopRequestInput } from '../lib/workspace/validation'
import type { StorefrontSettings, WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

const configuredEnv = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017',
  MONGODB_DB: 'doughforge',
  BETTER_AUTH_SECRET: '12345678901234567890123456789012',
}

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function bakeryDate(days: number): string {
  return later(days)
}

function storefrontInput(settings: StorefrontSettings, overrides: Partial<StorefrontSettings> = {}) {
  return {
    enabled: overrides.enabled ?? settings.enabled,
    headline: overrides.headline ?? settings.headline,
    intro: overrides.intro ?? settings.intro,
    banner: overrides.banner ?? settings.banner,
    earliestRequestDate: overrides.earliestRequestDate ?? settings.earliestRequestDate,
    pickupNote: overrides.pickupNote ?? settings.pickupNote,
    deliveryNote: overrides.deliveryNote ?? settings.deliveryNote,
    deliveryFeeCents: overrides.deliveryFeeCents ?? settings.deliveryFeeCents,
    freeDeliveryOverCents: overrides.freeDeliveryOverCents ?? settings.freeDeliveryOverCents,
    depositPercent: overrides.depositPercent ?? settings.depositPercent,
    replyNote: overrides.replyNote ?? settings.replyNote,
    shopAvailableFrom: overrides.shopAvailableFrom ?? settings.shopAvailableFrom,
    shopAvailableUntil: overrides.shopAvailableUntil ?? settings.shopAvailableUntil,
    seasonalStartsOn: overrides.seasonalStartsOn ?? settings.seasonalStartsOn,
    seasonalEndsOn: overrides.seasonalEndsOn ?? settings.seasonalEndsOn,
    seasonalHeadline: overrides.seasonalHeadline ?? settings.seasonalHeadline,
  }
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

async function healthyStore() {
  return getWorkspaceHealth(async () => undefined, configuredEnv)
}

test('workspace health reports local operational checks without printing secrets', async () => {
  const health = await getWorkspaceHealth(async () => undefined, {
    ...configuredEnv,
    DOUGHFORGE_KILL_SWITCH: 'analytics-intake',
  })
  assert.equal(health.ok, true)
  assert.equal(health.configured, true)
  assert.equal(health.mongo, 'ok')
  assert.equal(health.killSwitch.defaultSafe, false)
  assert.deepEqual(health.killSwitch.disabled, ['analytics-intake'])
  assert.equal(health.analyticsIntake, 'disabled')
  assert.equal(health.analyticsRetentionDays, ANALYTICS_RETENTION_DAYS)
  assert.equal(health.publicDemoShop, 'available')
  assert.equal(health.exportMode, 'on-demand')
  assert.equal(health.restoreMode, 'local')
  assert.equal(workspaceHealthOmitsSecrets(health), true)
  const payload = JSON.stringify(health)
  assert.equal(payload.includes(configuredEnv.MONGODB_URI), false)
  assert.equal(payload.includes(configuredEnv.BETTER_AUTH_SECRET), false)
  assert.equal(payload.includes('mongodb://'), false)

  const missing = await getWorkspaceHealth(async () => undefined, { MONGODB_URI: '', MONGODB_DB: 'doughforge' })
  assert.equal(missing.ok, false)
  assert.equal(missing.configured, false)
  assert.equal(missing.mongo, 'unavailable')
  assert.equal(missing.analyticsIntake, 'unavailable')
  assert.equal(workspaceHealthOmitsSecrets(missing), true)
  assert.deepEqual(missing.missing, ['MONGODB_URI', 'BETTER_AUTH_SECRET'])

  const down = await getWorkspaceHealth(async () => {
    throw new Error('mongo down')
  }, configuredEnv)
  assert.equal(down.ok, false)
  assert.equal(down.mongo, 'error')
  assert.equal(down.analyticsIntake, 'unavailable')
})

test('bakery support view lists local checks and tenant usage counts', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-manager-support',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-employee-support',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const item = await addCatalogItem(store, owner, {
    name: 'Support cake',
    priceCents: 1800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 2,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const preferredDate = later(4)
  await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 2, first.locations[0].id, 'first@example.test', preferredDate))
  await createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(item.id, 1, first.locations[0].id, 'wait@example.test', preferredDate))

  const health = await healthyStore()
  const ownerView = await getBakerySupportView(store, owner, health)
  const managerView = await getBakerySupportView(store, manager, health, first.bakery.id)
  const employeeView = await getBakerySupportView(store, employee, health, first.bakery.id)
  const otherView = await getBakerySupportView(store, otherOwner, health)

  assert.equal(roleAllows('owner', 'read-support'), true)
  assert.equal(roleAllows('manager', 'read-support'), true)
  assert.equal(roleAllows('employee', 'read-support'), true)
  assert.equal(ownerView.bakeryName, 'Kay & Rose')
  assert.equal(ownerView.counts.catalogItems, 1)
  assert.equal(ownerView.counts.requests, 2)
  assert.equal(ownerView.counts.waitlists, 1)
  assert.equal(ownerView.checks.find((check) => check.id === 'workspace-configured')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'mongo-reachable')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'kill-switch')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'public-shop')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'public-site')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'analytics-intake')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'backup-export')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'restore')?.status, 'ok')
  assert.equal(ownerView.checks.find((check) => check.id === 'retention')?.detail.includes(String(ANALYTICS_RETENTION_DAYS)), true)
  assert.equal(managerView.counts.waitlists, 1)
  assert.equal(employeeView.checks.find((check) => check.id === 'backup-export')?.status, 'attention')
  assert.equal(employeeView.checks.find((check) => check.id === 'restore')?.status, 'attention')
  assert.equal(otherView.bakeryName, 'Other Bakery')
  assert.equal(otherView.counts.catalogItems, 0)
  assert.equal(otherView.counts.requests, 0)
  assert.equal(JSON.stringify(otherView).includes('Support cake'), false)
  assert.equal(JSON.stringify(otherView).includes('wait@example.test'), false)
  assert.equal(JSON.stringify(ownerView).includes(configuredEnv.BETTER_AUTH_SECRET), false)
  assert.equal(JSON.stringify(ownerView).includes(first.bakery.id), false)
  assert.equal(second.bakery.name, 'Other Bakery')
})

test('bakery support stays fail-closed for logged-out and cross-bakery reads', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  const health = await healthyStore()

  await assert.rejects(() => getBakerySupportView(store, null, health), WorkspaceAuthError)
  await assert.rejects(() => getBakerySupportView(store, owner, health, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakerySupportView(store, otherOwner, health, first.bakery.id), WorkspaceForbiddenError)
})

test('support checks report kill switch, expired public links, and unavailable storage', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await updateStorefrontSettings(store, owner, storefrontInput(first.bakery.storefront, {
    shopAvailableUntil: bakeryDate(-1),
  }))
  await updateBakerySiteSettings(store, owner, {
    siteEnabled: true,
    about: 'Closed for the season.',
    siteAvailableUntil: bakeryDate(-1),
  })
  const snapshot = await getWorkspaceSnapshot(store, owner)
  assert.ok(snapshot)
  const health = await healthyStore()
  const expired = buildBakerySupportView({
    bakery: snapshot.bakery,
    membership: snapshot.membership,
    usage: snapshot.usage,
    requests: snapshot.requests,
    health,
    today: later(0),
  })
  assert.equal(expired.checks.find((check) => check.id === 'public-shop')?.status, 'attention')
  assert.equal(expired.checks.find((check) => check.id === 'public-site')?.status, 'attention')

  const killedHealth = await getWorkspaceHealth(async () => undefined, {
    ...configuredEnv,
    DOUGHFORGE_KILL_SWITCH: 'public-shop,public-sites,analytics-intake',
  })
  const killed = await getBakerySupportView(store, owner, killedHealth, undefined, {
    ...configuredEnv,
    DOUGHFORGE_KILL_SWITCH: 'public-shop,public-sites,analytics-intake',
  })
  assert.equal(killed.checks.find((check) => check.id === 'kill-switch')?.status, 'disabled')
  assert.equal(killed.checks.find((check) => check.id === 'public-shop')?.status, 'disabled')
  assert.equal(killed.checks.find((check) => check.id === 'public-site')?.status, 'disabled')
  assert.equal(killed.checks.find((check) => check.id === 'analytics-intake')?.status, 'disabled')

  const unavailable = await getBakerySupportView(store, owner, await getWorkspaceHealth(async () => {
    throw new Error('mongo down')
  }, configuredEnv))
  assert.equal(unavailable.checks.find((check) => check.id === 'mongo-reachable')?.status, 'unavailable')
  assert.equal(unavailable.checks.find((check) => check.id === 'backup-export')?.status, 'unavailable')
  assert.equal(unavailable.checks.find((check) => check.id === 'restore')?.status, 'unavailable')
})

test('support internals stay off public pages and health stays secret-free in source', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const shopPayload = JSON.stringify(shop)
  assert.equal(shopPayload.includes('waitlists'), false)
  assert.equal(shopPayload.includes(first.bakery.id), false)
  assert.equal('checks' in shop, false)

  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const demoShop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const liveShop = readFileSync(path.join(root, 'app/shop/[slug]/page.tsx'), 'utf8')
  const supportPage = readFileSync(path.join(root, 'app/workspace/support/page.tsx'), 'utf8')
  const supportRoute = readFileSync(path.join(root, 'app/api/workspace/support/route.ts'), 'utf8')
  const healthRoute = readFileSync(path.join(root, 'app/api/workspace/health/route.ts'), 'utf8')

  assert.match(supportPage, /Bakery support/)
  assert.match(supportRoute, /requireWorkspaceActor/)
  assert.match(supportRoute, /getBakerySupportView/)
  assert.match(healthRoute, /getWorkspaceHealth/)
  assert.match(healthRoute, /workspaceHealthOmitsSecrets/)
  assert.match(readFileSync(path.join(root, 'lib/workspace/navigation.ts'), 'utf8'), /'\/workspace\/support', needs: 'read-support'/)
  assert.doesNotMatch(home, /getBakerySupportView|Bakery support|read-support/)
  assert.doesNotMatch(demoShop, /getBakerySupportView|Bakery support|read-support/)
  assert.doesNotMatch(liveShop, /getBakerySupportView|Bakery support|read-support/)
  assert.doesNotMatch(healthRoute, /process\.env\.(MONGODB_URI|BETTER_AUTH_SECRET)/)
})
