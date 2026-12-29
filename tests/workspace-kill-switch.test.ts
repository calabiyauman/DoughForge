import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { SAMPLE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { WorkspaceKillSwitchError } from '../lib/workspace/errors'
import { getWorkspaceHealth } from '../lib/workspace/health'
import {
  KILL_SWITCH_SURFACES,
  getKillSwitchState,
  parseKillSwitchSurfaces,
} from '../lib/workspace/killSwitch'
import {
  addCatalogItem,
  applyWebsiteImport,
  completeOnboarding,
  createPublicShopRequest,
  exportBakeryBackup,
  getPublicBakerySite,
  getPublicStorefront,
  getWorkspaceSnapshot,
  previewAiContextImport,
  previewWebsiteImport,
  recordPublicAnalyticsEvent,
  saveCampaignDraft,
} from '../lib/workspace/service'
import { parseAiContextImportInput, parsePublicAnalyticsIntake, parseShopRequestInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const newOwner: WorkspaceActor = { userId: 'user-new', email: 'new@example.test', name: 'New' }

const SAMPLE_HTML = '<html><head><title>Sample Oven Bakery</title></head><body><h1>Sample Oven Bakery</h1><h2>Honey cake</h2><p>A sample loaf for $18.00.</p></body></html>'

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function envWith(flag: string | undefined): Record<string, string | undefined> {
  return flag === undefined ? {} : { DOUGHFORGE_KILL_SWITCH: flag }
}

test('kill switch defaults to a safe open state', () => {
  assert.deepEqual(parseKillSwitchSurfaces(undefined), [])
  assert.deepEqual(parseKillSwitchSurfaces(''), [])
  assert.deepEqual(parseKillSwitchSurfaces('off'), [])
  assert.equal(getKillSwitchState({}).defaultSafe, true)
  assert.deepEqual(getKillSwitchState({}).disabled, [])
  assert.deepEqual([...KILL_SWITCH_SURFACES], [
    'public-shop',
    'public-sites',
    'website-import',
    'ai-context-import',
    'analytics-intake',
    'new-onboarding',
    'assistant',
    'email',
    'connections',
    'early-access',
    'admin-inbox',
    'password-reset',
    'demo-booking',
    'google-places',
  ])
})

test('kill switch can disable one surface or every listed surface', () => {
  assert.deepEqual(parseKillSwitchSurfaces('public-shop, analytics-intake'), ['public-shop', 'analytics-intake'])
  assert.deepEqual(parseKillSwitchSurfaces('all'), [...KILL_SWITCH_SURFACES])
  assert.equal(getKillSwitchState({ DOUGHFORGE_KILL_SWITCH: 'public-sites' }).defaultSafe, false)
})

test('workspace health reports the local kill switch without changing fail-closed config checks', async () => {
  const health = await getWorkspaceHealth(async () => undefined, {
    MONGODB_URI: 'mongodb://127.0.0.1:27017',
    MONGODB_DB: 'doughforge',
    BETTER_AUTH_SECRET: '12345678901234567890123456789012',
    DOUGHFORGE_KILL_SWITCH: 'website-import',
  })
  assert.equal(health.ok, true)
  assert.equal(health.killSwitch.defaultSafe, false)
  assert.deepEqual(health.killSwitch.disabled, ['website-import'])

  const missing = await getWorkspaceHealth(async () => undefined, { MONGODB_URI: '', MONGODB_DB: 'doughforge' })
  assert.equal(missing.ok, false)
  assert.equal(missing.killSwitch.defaultSafe, true)
})

test('kill switch closes covered writes and public reads while workspace export stays available', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, SAMPLE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const item = snapshot.catalog[0]
  assert.ok(item)
  const requestBody = parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate: later(4),
    locationId: snapshot.locations[0]?.id ?? '',
    notes: '',
    items: [{ catalogItemId: item.id, quantity: 1 }],
  })
  const pageView = parsePublicAnalyticsIntake({
    name: 'page_view',
    path: `/shop/${snapshot.bakery.storefront.slug}`,
    surface: 'shop',
    slug: snapshot.bakery.storefront.slug,
  })

  await assert.rejects(
    () => getPublicStorefront(store, snapshot.bakery.storefront.slug, envWith('public-shop')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => createPublicShopRequest(store, snapshot.bakery.storefront.slug, requestBody, envWith('public-shop')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => getPublicBakerySite(store, snapshot.bakery.storefront.slug, envWith('public-sites')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => previewWebsiteImport(store, owner, { url: '', html: SAMPLE_HTML }, undefined, envWith('website-import')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => applyWebsiteImport(store, owner, { url: '', html: SAMPLE_HTML }, undefined, envWith('website-import')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => previewAiContextImport(store, owner, parseAiContextImportInput({ text: 'Bakery notes about weekend rolls.' }), undefined, envWith('ai-context-import')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => recordPublicAnalyticsEvent(store, pageView, null, envWith('analytics-intake')),
    WorkspaceKillSwitchError
  )
  await assert.rejects(
    () => completeOnboarding(store, newOwner, SAMPLE_PILOT_FIXTURE, { env: envWith('new-onboarding') }),
    WorkspaceKillSwitchError
  )

  const reloaded = await getWorkspaceSnapshot(store, owner)
  const backup = await exportBakeryBackup(store, owner)
  const updated = await completeOnboarding(store, owner, {
    ...SAMPLE_PILOT_FIXTURE,
    name: 'Harbor Loaf Bakery Updated',
  }, { env: envWith('new-onboarding') })
  const draft = await saveCampaignDraft(store, owner, { title: 'Still local', detail: 'Kill switch does not block drafts.' })
  await addCatalogItem(store, owner, {
    name: 'Local loaf',
    priceCents: 400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 4,
    leadTimeHours: 12,
  })

  assert.equal(reloaded?.bakery.name, 'Harbor Loaf Bakery')
  assert.equal(backup.catalog.length > 0, true)
  assert.equal(updated.bakery.name, 'Harbor Loaf Bakery Updated')
  assert.equal(draft.title, 'Still local')

  const shop = await getPublicStorefront(store, snapshot.bakery.storefront.slug, envWith(undefined))
  const site = await getPublicBakerySite(store, snapshot.bakery.storefront.slug, envWith(undefined))
  assert.equal(shop.bakery.name, 'Harbor Loaf Bakery Updated')
  assert.equal(site.bakery.name, 'Harbor Loaf Bakery Updated')
})

test('public marketing pages and demo shop stay available in source when the kill switch is unset', () => {
  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const cutter = readFileSync(path.join(root, 'components/cutter/CutterTool.tsx'), 'utf8')
  const shop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const liveShop = readFileSync(path.join(root, 'app/shop/[slug]/page.tsx'), 'utf8')
  const liveSite = readFileSync(path.join(root, 'app/site/[slug]/page.tsx'), 'utf8')
  const example = readFileSync(path.join(root, '.env.example'), 'utf8')

  assert.match(home, /href="\/shop"/)
  assert.match(home, /href="\/cutter"/)
  assert.match(cutter, /CookieCutterProvider/)
  assert.match(shop, /DEMO_SHOP_STOREFRONT/)
  assert.doesNotMatch(shop, /assertKillSwitchOpen|DOUGHFORGE_KILL_SWITCH/)
  assert.match(liveShop, /WorkspaceKillSwitchError/)
  assert.match(liveSite, /WorkspaceKillSwitchError/)
  assert.match(example, /DOUGHFORGE_KILL_SWITCH=/)
  assert.doesNotMatch(example, /DOUGHFORGE_KILL_SWITCH=\S/)
})
