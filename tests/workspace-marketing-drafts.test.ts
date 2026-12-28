import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { buildMarketingDrafts } from '../lib/workspace/marketingDrafts'
import {
  addCatalogItem,
  completeOnboarding,
  generateCampaignDraft,
  getPublicStorefront,
  getWorkspaceSnapshot,
} from '../lib/workspace/service'
import { parseCatalogItemInput, parseMarketingDraftInput } from '../lib/workspace/validation'
import { WorkspaceNotFoundError, WorkspaceValidationError } from '../lib/workspace/errors'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }

test('generated drafts stay factual, tenant-scoped, and off the public shop', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const rolls = snapshot.catalog.find((item) => item.name === 'Cinnamon rolls')
  assert.ok(rolls)

  const generated = await generateCampaignDraft(store, owner, parseMarketingDraftInput({
    catalogItemId: rolls.id,
    ownerNote: 'Mention weekend pickup only.',
  }))

  const facebook = generated.channels.find((channel) => channel.channel === 'facebook')
  const instagram = generated.channels.find((channel) => channel.channel === 'instagram')
  const email = generated.channels.find((channel) => channel.channel === 'email')
  assert.ok(facebook && instagram && email)
  assert.match(facebook.body, /Kay & Rose/)
  assert.match(facebook.body, /Cinnamon rolls/)
  assert.match(facebook.body, /\$4\.00/)
  assert.match(facebook.body, /Johnsonburg/)
  assert.match(facebook.body, /Mention weekend pickup only/)
  assert.equal(facebook.body.includes('cost'), false)
  assert.equal(generated.photoReady, false)
  assert.match(generated.photoNote, /Add an original bakery photo/)
  assert.match(generated.costNote, /Written from your product’s details/)
  assert.match(generated.planningNote, /America\/New_York/)
  assert.ok(facebook.body.length <= facebook.characterCap)
  assert.ok(instagram.body.length <= instagram.characterCap)
  assert.ok(email.body.length <= email.characterCap)
  assert.match(generated.campaign.detail, /Mention weekend pickup only/)
  assert.equal(generated.campaign.posts?.facebook?.body, facebook.body)
  assert.deepEqual(generated.campaign.channels, ['facebook', 'instagram', 'email'])

  const shop = await getPublicStorefront(store, snapshot.bakery.storefront.slug)
  const shopJson = JSON.stringify(shop)
  assert.equal(shopJson.includes(generated.campaign.id), false)
  assert.equal(shopJson.includes('Mention weekend pickup only'), false)
  assert.equal(shopJson.includes('costCents'), false)

  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  await assert.rejects(
    () => generateCampaignDraft(store, otherOwner, { catalogItemId: rolls.id, ownerNote: '' }),
    WorkspaceNotFoundError
  )
  const otherView = await getWorkspaceSnapshot(store, otherOwner)
  assert.equal(otherView?.campaigns.some((campaign) => campaign.id === generated.campaign.id), false)
})

test('employees can generate drafts, and missing catalog IDs are rejected', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: snapshot.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  const rolls = snapshot.catalog.find((item) => item.name === 'Cinnamon rolls')
  assert.ok(rolls)
  const generated = await generateCampaignDraft(store, employee, { catalogItemId: rolls.id, ownerNote: '' })
  assert.equal(generated.campaign.createdBy, employee.userId)
  assert.throws(() => parseMarketingDraftInput({ ownerNote: 'No item' }), WorkspaceValidationError)
})

test('draft helper asks for a photo when none is stored and uses a catalog https photo when present', () => {
  const bakery = {
    id: 'bakery-1',
    name: 'Kay & Rose',
    timezone: 'America/New_York',
    tone: 'Direct' as const,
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
  const locations = [{ id: 'loc-1', bakeryId: 'bakery-1', name: 'Johnsonburg', city: 'Johnsonburg', region: 'PA', createdAt: '', updatedAt: '' }]
  const withoutPhoto = buildMarketingDrafts({
    bakery,
    locations,
    item: {
      id: 'item-1',
      bakeryId: 'bakery-1',
      name: 'Sourdough loaf',
      priceCents: 800,
      costCents: 250,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 12,
      locationCapacities: {},
      leadTimeHours: 36,
      description: 'Sample loaf.',
      category: 'Bread',
      occasion: '',
      priceNote: '',
      noticeLabel: 'Requires 36-hour notice',
      fulfillment: 'both',
      listedOnShop: true,
      seasonal: false,
      ctaLabel: 'Add to request',
      createdAt: '',
      updatedAt: '',
    },
  })
  assert.equal(withoutPhoto.photoReady, false)
  assert.equal(withoutPhoto.channels[0]?.body.includes('250'), false)

  const withPhoto = buildMarketingDrafts({
    bakery: { ...bakery, tone: 'Playful' },
    locations,
    item: {
      id: 'item-2',
      bakeryId: 'bakery-1',
      name: 'Cookie box',
      priceCents: 1800,
      costCents: null,
      photoUrl: 'https://example.test/cookies.jpg',
      photoId: '',
      dailyCapacity: 10,
      locationCapacities: {},
      leadTimeHours: 24,
      description: 'Sample cookie box.',
      category: 'Cookies',
      occasion: 'gifting',
      priceNote: '',
      noticeLabel: '',
      fulfillment: 'both',
      listedOnShop: true,
      seasonal: false,
      ctaLabel: 'Build a cookie tray',
      createdAt: '',
      updatedAt: '',
    },
  })
  assert.equal(withPhoto.photoReady, true)
  assert.match(withPhoto.channels[0]?.body ?? '', /Cookie box is ready at Kay & Rose/)
})

test('unlisted items omit the public shop path from generated copy', async () => {
  const store = new MemoryWorkspaceStore()
  await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, owner, parseCatalogItemInput({
    name: 'Private tart',
    priceCents: 1200,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 48,
    listedOnShop: false,
  }))
  const generated = await generateCampaignDraft(store, owner, { catalogItemId: item.id, ownerNote: '' })
  assert.equal(generated.channels.some((channel) => channel.body.includes('/shop/')), false)
})
