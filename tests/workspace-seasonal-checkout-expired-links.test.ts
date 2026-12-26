import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { DEMO_SHOP_STOREFRONT } from '../lib/workspace/demoShop'
import {
  catalogItemIsPubliclyListed,
  publicLinkState,
  seasonalWindowIsOpen,
} from '../lib/workspace/publicAvailability'
import {
  addCatalogItem,
  calendarDateInTimeZone,
  completeOnboarding,
  createPublicShopRequest,
  exportBakeryBackup,
  getPublicBakerySite,
  getPublicStorefront,
  restoreBakeryFromBackup,
  updateBakerySiteSettings,
  updateStorefrontSettings,
} from '../lib/workspace/service'
import {
  WorkspaceExpiredError,
  WorkspaceForbiddenError,
  WorkspaceKillSwitchError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseBakerySiteInput, parseShopRequestInput, parseStorefrontInput } from '../lib/workspace/validation'
import type { StorefrontSettings, WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const TIMEZONE = 'America/New_York'

function bakeryDate(days: number): string {
  const today = calendarDateInTimeZone(new Date(), TIMEZONE)
  const date = new Date(`${today}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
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

test('public link helpers use bakery calendar dates and keep demo shop data available', () => {
  assert.equal(publicLinkState('', '', '2026-12-25'), 'open')
  assert.equal(publicLinkState('2026-12-26', '', '2026-12-25'), 'not_yet_open')
  assert.equal(publicLinkState('', '2026-12-24', '2026-12-25'), 'expired')
  assert.equal(publicLinkState('', '2026-12-25', '2026-12-25'), 'open')
  assert.equal(seasonalWindowIsOpen({
    seasonalStartsOn: '2026-12-20',
    seasonalEndsOn: '2026-12-26',
  } as StorefrontSettings, '2026-12-25'), true)
  assert.equal(catalogItemIsPubliclyListed({ listedOnShop: true, seasonal: true }, false), false)
  assert.equal(catalogItemIsPubliclyListed({ listedOnShop: true, seasonal: true }, true), true)
  assert.equal(DEMO_SHOP_STOREFRONT.bakery.storefront.slug, 'demo')
  assert.equal(DEMO_SHOP_STOREFRONT.catalog.length > 0, true)
  const demoShop = readFileSync(path.join(__dirname, '..', 'app', 'shop', 'page.tsx'), 'utf8')
  const demoSite = readFileSync(path.join(__dirname, '..', 'app', 'site', 'page.tsx'), 'utf8')
  assert.match(demoShop, /DEMO_SHOP_STOREFRONT/)
  assert.match(demoSite, /DEMO_SHOP_STOREFRONT/)
})

test('seasonal items stay off the public shop outside the window and can be requested inside it', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const everyday = await addCatalogItem(store, owner, {
    name: 'Everyday loaf',
    priceCents: 800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 8,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const seasonal = await addCatalogItem(store, owner, {
    name: 'Gingerbread house',
    priceCents: 3200,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 0,
    listedOnShop: true,
    seasonal: true,
  })

  const closedShop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(closedShop.catalog.some((item) => item.name === 'Everyday loaf'), true)
  assert.equal(closedShop.catalog.some((item) => item.name === 'Gingerbread house'), false)

  await updateStorefrontSettings(store, owner, storefrontInput(first.bakery.storefront, {
    seasonalStartsOn: bakeryDate(3),
    seasonalEndsOn: bakeryDate(10),
    seasonalHeadline: 'Holiday request window',
  }))
  const stillClosed = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(stillClosed.catalog.some((item) => item.id === seasonal.id), false)
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, requestBody(seasonal.id, 1, first.locations[0].id, 'season@example.test', bakeryDate(5))),
    WorkspaceValidationError
  )

  await updateStorefrontSettings(store, owner, storefrontInput((await store.getBakery(first.bakery.id))!.storefront, {
    seasonalStartsOn: bakeryDate(-1),
    seasonalEndsOn: bakeryDate(4),
    seasonalHeadline: 'Holiday request window',
  }))
  const openShop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const openSite = await getPublicBakerySite(store, first.bakery.storefront.slug)
  assert.equal(openShop.bakery.storefront.headline, 'Holiday request window')
  assert.equal(openShop.catalog.some((item) => item.id === seasonal.id), true)
  assert.equal(openSite.catalog.some((item) => item.id === seasonal.id), true)
  assert.equal(JSON.stringify(openShop).includes(first.bakery.id), false)
  assert.equal(JSON.stringify(openShop).includes('dailyCapacity'), false)
  assert.equal(JSON.stringify(openShop).includes('locationCapacities'), false)
  assert.equal('seasonal' in (openShop.catalog[0] ?? {}), false)

  const created = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(seasonal.id, 1, first.locations[0].id, 'season@example.test', bakeryDate(5))
  )
  assert.equal(created.status, 'requested')
  await assert.rejects(
    () => createPublicShopRequest(
      store,
      first.bakery.storefront.slug,
      requestBody(seasonal.id, 1, first.locations[0].id, 'season@example.test', bakeryDate(5))
    ),
    WorkspaceValidationError
  )

  const waitlisted = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(seasonal.id, 4, first.locations[0].id, 'wait-season@example.test', bakeryDate(5))
  )
  assert.equal(waitlisted.status, 'waitlisted')
  const everydayRequest = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(everyday.id, 1, first.locations[0].id, 'everyday@example.test', bakeryDate(5))
  )
  assert.equal(everydayRequest.status, 'requested')
})

test('expired shop and site links close after the bakery date and unknown slugs stay hidden', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-seasonal',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  await updateStorefrontSettings(store, owner, storefrontInput(first.bakery.storefront, {
    shopAvailableUntil: bakeryDate(-1),
  }))
  await updateBakerySiteSettings(store, owner, {
    siteEnabled: true,
    about: 'Closed for the season.',
    siteAvailableUntil: bakeryDate(-1),
  })

  await assert.rejects(() => getPublicStorefront(store, first.bakery.storefront.slug), WorkspaceExpiredError)
  await assert.rejects(() => getPublicBakerySite(store, first.bakery.storefront.slug), WorkspaceExpiredError)
  await assert.rejects(
    () => createPublicShopRequest(
      store,
      first.bakery.storefront.slug,
      requestBody('missing-item', 1, first.locations[0].id, 'late@example.test', bakeryDate(5))
    ),
    WorkspaceExpiredError
  )

  try {
    await getPublicStorefront(store, 'unknown-bakery-slug')
    assert.fail('unknown shop slug should stay unavailable')
  } catch (error) {
    assert.equal(error instanceof WorkspaceNotFoundError, true)
    assert.equal(String(error).includes(first.bakery.id), false)
    assert.equal(String(error).includes(first.bakery.name), false)
    assert.equal(String(error).includes(second.bakery.id), false)
  }
  try {
    await getPublicBakerySite(store, 'unknown-bakery-slug')
    assert.fail('unknown site slug should stay unavailable')
  } catch (error) {
    assert.equal(error instanceof WorkspaceNotFoundError, true)
    assert.equal(String(error).includes(first.bakery.name), false)
  }

  const otherShop = await getPublicStorefront(store, second.bakery.storefront.slug)
  assert.equal(otherShop.bakery.name, 'Other Bakery')
  assert.equal(JSON.stringify(otherShop).includes(second.bakery.id), false)

  await assert.rejects(
    () => updateStorefrontSettings(store, employee, storefrontInput(first.bakery.storefront, { shopAvailableUntil: bakeryDate(2) }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => updateBakerySiteSettings(store, otherOwner, { siteEnabled: true, about: 'Hijack', siteAvailableUntil: bakeryDate(2) }, first.bakery.id),
    WorkspaceForbiddenError
  )

  await updateStorefrontSettings(store, owner, storefrontInput((await store.getBakery(first.bakery.id))!.storefront, {
    shopAvailableUntil: bakeryDate(2),
  }))
  await updateBakerySiteSettings(store, owner, {
    siteEnabled: true,
    about: 'Open again.',
    siteAvailableUntil: bakeryDate(2),
  })
  assert.equal((await getPublicStorefront(store, first.bakery.storefront.slug)).bakery.name, 'Kay & Rose')
  assert.equal((await getPublicBakerySite(store, first.bakery.storefront.slug)).bakery.name, 'Kay & Rose')
})

test('duplicate pending orders stay rejected and kill switch still closes public shops', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, owner, {
    name: 'Pickup rolls',
    priceCents: 400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const request = requestBody(item.id, 1, first.locations[0].id, 'dup@example.test', bakeryDate(5))
  const created = await createPublicShopRequest(store, first.bakery.storefront.slug, request)
  assert.equal(created.status, 'requested')
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, request),
    WorkspaceValidationError
  )
  await assert.rejects(
    () => getPublicStorefront(store, first.bakery.storefront.slug, { DOUGHFORGE_KILL_SWITCH: 'public-shop' }),
    WorkspaceKillSwitchError
  )
})

test('privacy export and restore keep seasonal windows and availability dates', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await addCatalogItem(store, owner, {
    name: 'Yule log',
    priceCents: 2800,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 3,
    leadTimeHours: 0,
    listedOnShop: true,
    seasonal: true,
  })
  await updateStorefrontSettings(store, owner, storefrontInput(first.bakery.storefront, {
    shopAvailableFrom: bakeryDate(-2),
    shopAvailableUntil: bakeryDate(20),
    seasonalStartsOn: bakeryDate(-1),
    seasonalEndsOn: bakeryDate(10),
    seasonalHeadline: 'Holiday request window',
  }))
  await updateBakerySiteSettings(store, owner, {
    siteEnabled: true,
    about: 'Seasonal pickup.',
    siteAvailableFrom: bakeryDate(-2),
    siteAvailableUntil: bakeryDate(20),
  })

  const backup = await exportBakeryBackup(store, owner)
  assert.equal(backup.bakery.storefront.seasonalHeadline, 'Holiday request window')
  assert.equal(backup.catalog.some((item) => item.name === 'Yule log' && item.seasonal), true)
  assert.equal(backup.siteSettings.siteAvailableUntil, bakeryDate(20))

  await updateStorefrontSettings(store, owner, storefrontInput((await store.getBakery(first.bakery.id))!.storefront, {
    seasonalHeadline: '',
    shopAvailableUntil: '',
  }))
  await restoreBakeryFromBackup(store, owner, {
    confirm: first.bakery.storefront.slug,
    dryRun: false,
    export: backup,
  })
  const restored = await store.getBakery(first.bakery.id)
  assert.equal(restored?.storefront.seasonalHeadline, 'Holiday request window')
  assert.equal(restored?.storefront.shopAvailableUntil, bakeryDate(20))
  assert.equal(restored?.storefront.siteAvailableUntil, bakeryDate(20))
  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(shop.catalog.some((item) => item.name === 'Yule log'), true)
})

test('seasonal window and availability dates reject impossible ranges', () => {
  assert.throws(() => parseStorefrontInput({
    headline: 'Holiday shop',
    seasonalStartsOn: '2026-12-20',
  }), WorkspaceValidationError)
  assert.throws(() => parseStorefrontInput({
    headline: 'Holiday shop',
    shopAvailableFrom: '2026-12-26',
    shopAvailableUntil: '2026-12-20',
  }), WorkspaceValidationError)
  assert.throws(() => parseBakerySiteInput({
    siteEnabled: true,
    about: '',
    siteAvailableUntil: '2026-02-31',
  }), WorkspaceValidationError)
})
