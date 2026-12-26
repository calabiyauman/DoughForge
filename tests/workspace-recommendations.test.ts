import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { buildLocalRecommendations } from '../lib/workspace/recommendations'
import {
  addCatalogItem,
  completeOnboarding,
  getPublicStorefront,
  getWorkspaceSnapshot,
  importSalesCsv,
  updateCatalogItem,
} from '../lib/workspace/service'
import { parseCatalogItemInput, parseSalesCsv } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

test('local recommendations use bakery sales, costs, and posting windows', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const rolls = snapshot.catalog.find((item) => item.name === 'Cinnamon rolls')
  assert.ok(rolls)

  const empty = await getWorkspaceSnapshot(store, owner)
  assert.equal(empty?.recommendations.items.some((item) => item.marginStatus === 'unavailable'), true)
  assert.equal(empty?.recommendations.unavailable.some((note) => note.includes('No imported sales')), true)

  await updateCatalogItem(store, owner, rolls.id, {
    name: rolls.name,
    priceCents: rolls.priceCents,
    costCents: 150,
    photoUrl: rolls.photoUrl,
    photoId: rolls.photoId,
    dailyCapacity: rolls.dailyCapacity,
    leadTimeHours: rolls.leadTimeHours,
    description: rolls.description,
    category: rolls.category,
    occasion: rolls.occasion,
    listedOnShop: rolls.listedOnShop,
    ctaLabel: rolls.ctaLabel,
  })
  await importSalesCsv(store, owner, parseSalesCsv('item,quantity,revenue,date\nCinnamon rolls,12,48.00,2026-12-20\nMystery tart,2,18.00,2026-12-21'))

  const loaded = await getWorkspaceSnapshot(store, owner)
  const rollsRec = loaded?.recommendations.items.find((item) => item.name === 'Cinnamon rolls')
  const tartRec = loaded?.recommendations.items.find((item) => item.name === 'Mystery tart')
  assert.equal(rollsRec?.salesQuantity, 12)
  assert.equal(rollsRec?.unitMarginCents, 250)
  assert.equal(rollsRec?.marginStatus, 'ok')
  assert.match(rollsRec?.postingWindow ?? '', /America\/New_York/)
  assert.equal(tartRec?.catalogItemId, null)
  assert.equal(tartRec?.marginStatus, 'unavailable')

  const other = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  const otherView = await getWorkspaceSnapshot(store, otherOwner)
  assert.equal(otherView?.recommendations.items.some((item) => item.salesQuantity > 0), false)
  assert.equal(other.bakery.id === snapshot.bakery.id, false)
})

test('public shop catalog still omits recorded item cost', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await addCatalogItem(store, owner, parseCatalogItemInput({
    name: 'Costed loaf',
    priceCents: 800,
    costCents: 300,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 24,
    listedOnShop: true,
  }))
  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(shop.catalog.some((item) => 'costCents' in item), false)
  assert.equal(JSON.stringify(shop).includes('costCents'), false)
})

test('catalog updates keep a recorded cost unless the payload clears it', async () => {
  const store = new MemoryWorkspaceStore()
  await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const created = await addCatalogItem(store, owner, parseCatalogItemInput({
    name: 'Costed loaf',
    priceCents: 800,
    costCents: 300,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 24,
  }))

  const omitted = parseCatalogItemInput({
    name: 'Costed loaf',
    priceCents: 850,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 24,
  })
  assert.equal(omitted.costCents, undefined)
  const kept = await updateCatalogItem(store, owner, created.id, omitted)
  assert.equal(kept.costCents, 300)
  assert.equal(kept.priceCents, 850)

  const cleared = await updateCatalogItem(store, owner, created.id, parseCatalogItemInput({
    name: 'Costed loaf',
    priceCents: 850,
    costCents: null,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 24,
  }))
  assert.equal(cleared.costCents, null)
})

test('recommendation helper stays honest when sales dates fall outside the last week', () => {
  const bakery = {
    id: 'bakery-1',
    name: 'Kay & Rose',
    timezone: 'America/New_York',
    tone: 'Warm' as const,
    branding: { primaryColor: '#354edb' },
    hours: KAY_AND_ROSE_PILOT_FIXTURE.hours,
    goals: KAY_AND_ROSE_PILOT_FIXTURE.goals,
    voiceSample: '',
    defaultLeadTimeHours: 24,
    storefront: {
      slug: 'kay-rose-test',
      enabled: true,
      headline: 'Shop',
      intro: '',
      banner: '',
      earliestRequestDate: '',
      pickupNote: '',
      deliveryNote: '',
      deliveryFeeCents: 0,
      freeDeliveryOverCents: 0,
      depositPercent: 0,
      replyNote: '',
      siteEnabled: true,
      about: '',
      importedFromUrl: '',
      shopAvailableFrom: '',
      shopAvailableUntil: '',
      siteAvailableFrom: '',
      siteAvailableUntil: '',
      seasonalStartsOn: '',
      seasonalEndsOn: '',
      seasonalHeadline: '',
    },
    onboardingComplete: true,
    createdAt: '',
    updatedAt: '',
  }
  const recommendations = buildLocalRecommendations(bakery, [], [{
    id: 'sale-1',
    bakeryId: 'bakery-1',
    itemName: 'Cinnamon rolls',
    quantity: 4,
    revenueCents: 1600,
    soldOn: '2026-12-01',
    importedAt: '',
  }], new Date('2026-12-25T17:00:00Z'))
  assert.equal(recommendations.lastSevenDaysQuantity, 0)
  assert.equal(recommendations.items[0]?.salesQuantity, 4)
})
