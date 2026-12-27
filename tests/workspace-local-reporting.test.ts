import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { roleAllows } from '../lib/workspace/authorization'
import {
  HOURS_SAVED_FORMULA,
  HOURS_SAVED_PER_CAMPAIGN_DRAFT,
  HOURS_SAVED_PER_COMPLETED_ORDER,
  HOURS_SAVED_PER_PRODUCTION_LIST_DATE,
  buildLocalBakeryReport,
} from '../lib/workspace/reporting'
import {
  addCatalogItem,
  completeOnboarding,
  createPublicShopRequest,
  exportBakeryBackup,
  getBakeryReport,
  getPublicStorefront,
  getWorkspaceSnapshot,
  importSalesCsv,
  restoreBakeryFromBackup,
  saveCampaignDraft,
  updateCatalogItem,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
} from '../lib/workspace/errors'
import { parseSalesCsv, parseShopRequestInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function requestBody(
  catalogItemId: string,
  quantity: number,
  locationId: string,
  email: string,
  preferredDate: string,
  customerName = 'Alex Baker'
) {
  return parseShopRequestInput({
    customerName,
    email,
    phone: '555-0100',
    fulfillment: 'pickup',
    preferredDate,
    locationId,
    notes: '',
    items: [{ catalogItemId, quantity }],
  })
}

async function completeRequest(store: MemoryWorkspaceStore, requestId: string) {
  await updateShopRequestStatus(store, owner, requestId, 'confirmed')
  await updateShopRequestStatus(store, owner, requestId, 'ready')
  await updateShopRequestStatus(store, owner, requestId, 'completed')
}

test('local bakery report uses existing records and keeps missing cost unavailable', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-report',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-manager-report',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })

  const rolls = await addCatalogItem(store, owner, {
    name: 'Cinnamon rolls',
    priceCents: 400,
    costCents: 150,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 1,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  const tart = await addCatalogItem(store, owner, {
    name: 'Mystery tart',
    priceCents: 900,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 0,
    listedOnShop: true,
  })
  await addCatalogItem(store, otherOwner, {
    name: 'Secret loaf',
    priceCents: 800,
    costCents: 100,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 6,
    leadTimeHours: 0,
    listedOnShop: true,
  })

  const firstDate = later(4)
  const secondDate = later(6)
  const capacityDate = later(8)
  const locationId = first.locations[0].id
  const firstRepeat = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(rolls.id, 1, locationId, 'repeat@example.test', firstDate)
  )
  await completeRequest(store, firstRepeat.id)
  const secondRepeat = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(rolls.id, 1, locationId, 'repeat@example.test', secondDate, 'Alex Baker')
  )
  await updateShopRequestStatus(store, owner, secondRepeat.id, 'confirmed')

  const declined = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(tart.id, 1, locationId, 'declined@example.test', firstDate, 'Declined Guest')
  )
  await updateShopRequestStatus(store, owner, declined.id, 'declined')

  const reserved = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(rolls.id, 1, locationId, 'hold@example.test', capacityDate, 'Hold Guest')
  )
  await updateShopRequestStatus(store, owner, reserved.id, 'confirmed')
  const waitlisted = await createPublicShopRequest(
    store,
    first.bakery.storefront.slug,
    requestBody(rolls.id, 1, locationId, 'wait@example.test', capacityDate, 'Wait Guest')
  )
  assert.equal(waitlisted.status, 'waitlisted')

  await importSalesCsv(store, owner, parseSalesCsv('item,quantity,revenue,date\nCinnamon rolls,2,8.00,2026-12-20\nMystery tart,1,9.00,2026-12-21'))
  await saveCampaignDraft(store, owner, { title: 'Weekend rolls', detail: 'Pickup after 9.' })

  const ownerReport = await getBakeryReport(store, owner)
  const managerReport = await getBakeryReport(store, manager, first.bakery.id)
  const employeeReport = await getBakeryReport(store, employee, first.bakery.id)
  const snapshot = await getWorkspaceSnapshot(store, owner)
  const otherReport = await getBakeryReport(store, otherOwner)

  assert.equal(roleAllows('employee', 'read-reports'), true)
  assert.equal(ownerReport.repeatSales.repeatCustomerCount, 1)
  assert.equal(ownerReport.repeatSales.customers[0]?.email, 'repeat@example.test')
  assert.equal(ownerReport.repeatSales.customers[0]?.orderCount, 2)
  assert.equal(ownerReport.lostOrders.declinedCount, 1)
  assert.equal(ownerReport.lostOrders.waitlistedNeverConfirmedCount, 1)
  assert.equal(ownerReport.lostOrders.capacityRejectedCount, 1)
  assert.equal(ownerReport.lostOrders.lostOrderCount, 2)
  assert.equal(ownerReport.profit.completedRequestItemRevenueCents, 400)
  assert.equal(ownerReport.profit.importedSalesRevenueCents, 1700)
  assert.equal(ownerReport.profit.contributionStatus, 'partial')
  assert.equal(ownerReport.profit.contributionCents, null)
  assert.equal(ownerReport.profit.knownContributionCents, 750)
  assert.equal(ownerReport.profit.lines.some((line) => line.name === 'Mystery tart' && line.contributionStatus === 'unavailable'), true)
  assert.equal(ownerReport.adSpend.status, 'ok')
  assert.equal(ownerReport.adSpend.cents, 0)
  assert.equal(ownerReport.adSpend.recordCount, 0)
  assert.equal(ownerReport.hoursSaved.campaignDraftsSaved, 1)
  assert.equal(ownerReport.hoursSaved.completedOrders, 1)
  assert.equal(ownerReport.hoursSaved.productionListDates, 3)
  assert.equal(
    ownerReport.hoursSaved.estimatedHoursSaved,
    Number((HOURS_SAVED_PER_CAMPAIGN_DRAFT + 3 * HOURS_SAVED_PER_PRODUCTION_LIST_DATE + HOURS_SAVED_PER_COMPLETED_ORDER).toFixed(2))
  )
  assert.equal(ownerReport.hoursSaved.formula, HOURS_SAVED_FORMULA)
  assert.equal(managerReport.repeatSales.repeatCustomerCount, 1)
  assert.equal(employeeReport.lostOrders.lostOrderCount, 2)
  assert.equal(snapshot?.report.repeatSales.repeatCustomerCount, 1)
  assert.equal(otherReport.repeatSales.repeatCustomerCount, 0)
  assert.equal(otherReport.profit.itemRevenueCents, 0)
  assert.equal(JSON.stringify(otherReport).includes('repeat@example.test'), false)
  assert.equal(JSON.stringify(otherReport).includes('Secret loaf'), false)

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const shopPayload = JSON.stringify(shop)
  assert.equal(shopPayload.includes('costCents'), false)
  assert.equal(shopPayload.includes('repeat@example.test'), false)
  assert.equal(shopPayload.includes(first.bakery.id), false)
  assert.equal(shopPayload.includes('knownContributionCents'), false)

  const ownerExport = await exportBakeryBackup(store, owner)
  assert.equal(ownerExport.report.repeatSales.customers[0]?.email, 'repeat@example.test')
  assert.equal(JSON.stringify(ownerExport).includes(second.bakery.id), false)

  await updateCatalogItem(store, owner, tart.id, {
    name: tart.name,
    priceCents: tart.priceCents,
    costCents: 300,
    photoUrl: tart.photoUrl,
    photoId: tart.photoId,
    dailyCapacity: tart.dailyCapacity,
    leadTimeHours: tart.leadTimeHours,
    listedOnShop: tart.listedOnShop,
  })
  const costed = await getBakeryReport(store, owner)
  assert.equal(costed.profit.contributionStatus, 'ok')
  assert.equal(costed.profit.contributionCents, 1350)

  const backup = await exportBakeryBackup(store, owner)
  await restoreBakeryFromBackup(store, owner, {
    confirm: first.bakery.storefront.slug,
    dryRun: false,
    export: JSON.parse(JSON.stringify(backup)),
  })
  const restored = await getBakeryReport(store, owner)
  assert.equal(restored.repeatSales.repeatCustomerCount, 1)
  assert.equal(restored.lostOrders.lostOrderCount, 2)
  assert.equal(restored.profit.contributionStatus, 'ok')
})

test('local bakery report stays fail-closed for logged-out and cross-bakery reads', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })

  await assert.rejects(() => getBakeryReport(store, null), WorkspaceAuthError)
  await assert.rejects(() => getBakeryReport(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryReport(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
})

test('report builder does not invent contribution when cost is missing', () => {
  const report = buildLocalBakeryReport(
    {
      id: 'bakery-1',
      name: 'Test',
      timezone: 'America/New_York',
      tone: 'Warm',
      branding: { primaryColor: '#112233' },
      hours: [],
      goals: { weeklyOrders: 10, weeklyRevenueCents: 10000 },
      voiceSample: '',
      defaultLeadTimeHours: 24,
      storefront: {
        slug: 'test',
        enabled: true,
        headline: '',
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
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    [{
      id: 'item-1',
      bakeryId: 'bakery-1',
      name: 'Cookie box',
      priceCents: 1200,
      costCents: null,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 4,
      locationCapacities: {},
      leadTimeHours: 24,
      description: '',
      category: 'Bakery',
      occasion: '',
      priceNote: '',
      noticeLabel: '',
      fulfillment: 'both',
      listedOnShop: true,
      seasonal: false,
      ctaLabel: 'Add',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }],
    [{
      id: 'sale-1',
      bakeryId: 'bakery-1',
      itemName: 'Cookie box',
      quantity: 2,
      revenueCents: 2400,
      soldOn: '2026-12-20',
      importedAt: '2026-12-21T00:00:00.000Z',
    }],
    [],
    []
  )

  assert.equal(report.profit.itemRevenueCents, 2400)
  assert.equal(report.profit.contributionStatus, 'unavailable')
  assert.equal(report.profit.contributionCents, null)
  assert.equal(report.profit.knownContributionCents, null)
  assert.equal(report.adSpend.cents, 0)
})

test('workspace report stays off public pages and ads tags', () => {
  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const shop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const workspace = readFileSync(path.join(root, 'app/workspace/sales/page.tsx'), 'utf8')
  const reportsRoute = readFileSync(path.join(root, 'app/api/workspace/reports/route.ts'), 'utf8')

  assert.match(workspace, /<BakeryReport report=\{report\} \/>/)
  assert.match(readFileSync(path.join(root, 'components/workspace/WorkspaceOverview.tsx'), 'utf8'), /How your bakery is doing/)
  assert.match(reportsRoute, /getBakeryReport/)
  assert.doesNotMatch(home, /Local bakery report|getBakeryReport|costCents/)
  assert.doesNotMatch(shop, /Local bakery report|getBakeryReport|costCents/)
  assert.doesNotMatch(home, /facebook\.net|googletagmanager|gtag\(|fbq\(/)
})
