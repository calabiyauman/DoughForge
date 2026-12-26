import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { parsePublicWebsiteUrl, parseWebsiteHtml } from '../lib/workspace/websiteImport'
import {
  applyWebsiteImport,
  completeOnboarding,
  createPublicShopRequest,
  getPublicBakerySite,
  getPublicStorefront,
  previewWebsiteImport,
  updateBakerySiteSettings,
  updateStorefrontSettings,
} from '../lib/workspace/service'
import {
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseBakerySiteInput, parseShopRequestInput, parseWebsiteImportInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

const SAMPLE_HTML = `<!doctype html>
<html>
  <head>
    <title>Sample Oven Bakery</title>
    <meta name="description" content="Neighborhood cakes and cookies in Sampletown.">
    <meta property="og:image" content="https://cdn.example.test/oven.jpg">
  </head>
  <body>
    <h1>Sample Oven Bakery</h1>
    <p>Saturday 8:00-14:00. Visit us in Sampletown, PA.</p>
    <h2>Honey cake</h2>
    <p>A sample loaf for $18.00.</p>
    <h2>Butter cookie tin</h2>
    <p>Confirm the price with the bakery.</p>
    <img src="https://cdn.example.test/cake.jpg" alt="Honey cake">
  </body>
</html>`

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

test('website import parser extracts public cues and rejects private urls', () => {
  const preview = parseWebsiteHtml(SAMPLE_HTML, 'https://example.test/bakery')
  assert.equal(preview.name, 'Sample Oven Bakery')
  assert.equal(preview.intro.includes('Sampletown'), true)
  assert.equal(preview.menuCues.some((cue) => cue.name === 'Honey cake' && cue.priceCents === 1800), true)
  assert.equal(preview.locations.some((location) => location.city === 'Sampletown' && location.region === 'PA'), true)
  assert.equal(preview.photoUrls.includes('https://cdn.example.test/oven.jpg'), true)
  assert.throws(() => parsePublicWebsiteUrl('http://example.test'), WorkspaceValidationError)
  assert.throws(() => parsePublicWebsiteUrl('https://127.0.0.1/bakery'), WorkspaceValidationError)
  assert.throws(() => parsePublicWebsiteUrl('https://localhost/bakery'), WorkspaceValidationError)
  assert.throws(() => parseWebsiteImportInput({}), WorkspaceValidationError)
  assert.equal(parseBakerySiteInput({ siteEnabled: false, about: 'Closed for a private event.' }).siteEnabled, false)
})

test('branded sites stay public, omit tenant internals, and close when disabled', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const site = await getPublicBakerySite(store, snapshot.bakery.storefront.slug)
  assert.equal(site.bakery.name, 'Kay & Rose')
  assert.equal(site.shopOpen, true)
  assert.equal(site.catalog.length > 0, true)
  assert.equal(JSON.stringify(site).includes(snapshot.bakery.id), false)
  assert.equal(JSON.stringify(site).includes('dailyCapacity'), false)
  assert.equal(JSON.stringify(site).includes('costCents'), false)
  assert.equal('goals' in site.bakery, false)

  await updateBakerySiteSettings(store, owner, { siteEnabled: false, about: 'Site paused.' })
  await assert.rejects(() => getPublicBakerySite(store, snapshot.bakery.storefront.slug), WorkspaceNotFoundError)
  const shop = await getPublicStorefront(store, snapshot.bakery.storefront.slug)
  assert.equal(shop.bakery.name, 'Kay & Rose')

  await updateBakerySiteSettings(store, owner, { siteEnabled: true, about: 'Pickup in two towns.' })
  await updateStorefrontSettings(store, owner, {
    enabled: false,
    headline: snapshot.bakery.storefront.headline,
    intro: snapshot.bakery.storefront.intro,
    banner: snapshot.bakery.storefront.banner,
    earliestRequestDate: snapshot.bakery.storefront.earliestRequestDate,
    pickupNote: snapshot.bakery.storefront.pickupNote,
    deliveryNote: snapshot.bakery.storefront.deliveryNote,
    deliveryFeeCents: snapshot.bakery.storefront.deliveryFeeCents,
    freeDeliveryOverCents: snapshot.bakery.storefront.freeDeliveryOverCents,
    depositPercent: snapshot.bakery.storefront.depositPercent,
    replyNote: snapshot.bakery.storefront.replyNote,
  })
  const closedShopSite = await getPublicBakerySite(store, snapshot.bakery.storefront.slug)
  assert.equal(closedShopSite.shopOpen, false)
  await assert.rejects(() => getPublicStorefront(store, snapshot.bakery.storefront.slug), WorkspaceNotFoundError)
})

test('owners can apply a reviewed import, employees cannot, and duplicate orders stay rejected', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  store.seedMembership({
    id: 'membership-employee-site',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })

  const preview = await previewWebsiteImport(store, owner, { url: '', html: SAMPLE_HTML })
  assert.equal(preview.menuCues.length >= 2, true)
  await assert.rejects(
    () => previewWebsiteImport(store, employee, { url: '', html: SAMPLE_HTML }, first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => applyWebsiteImport(store, otherOwner, { url: '', html: SAMPLE_HTML }, first.bakery.id),
    WorkspaceForbiddenError
  )

  const applied = await applyWebsiteImport(store, owner, { url: 'https://example.test/bakery', html: SAMPLE_HTML })
  assert.equal(applied.createdItems.includes('Honey cake'), true)
  const again = await applyWebsiteImport(store, owner, { url: 'https://example.test/bakery', html: SAMPLE_HTML })
  assert.equal(again.skippedItems.includes('Honey cake'), true)

  const site = await getPublicBakerySite(store, first.bakery.storefront.slug)
  assert.equal(site.bakery.storefront.headline, 'Sample Oven Bakery')
  assert.equal(site.catalog.some((item) => item.name === 'Honey cake'), true)
  assert.equal(site.catalog.some((item) => item.name === 'Butter cookie tin'), false)

  const honey = site.catalog.find((item) => item.name === 'Honey cake')
  assert.ok(honey)
  const preferredDate = later(5)
  const request = parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate,
    locationId: first.locations[0].id,
    notes: '',
    items: [{ catalogItemId: honey.id, quantity: 1 }],
  })
  const created = await createPublicShopRequest(store, first.bakery.storefront.slug, request)
  assert.equal(created.status, 'requested')
  await assert.rejects(
    () => createPublicShopRequest(store, first.bakery.storefront.slug, request),
    WorkspaceValidationError
  )
})
