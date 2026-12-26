import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { bakeryAdsTagsShouldLoad, sanitizeBakeryAds } from '../lib/workspace/ads'
import { marketingPixelsEnabled } from '../lib/workspace/analytics'
import { roleAllows } from '../lib/workspace/authorization'
import {
  completeOnboarding,
  exportBakeryBackup,
  getBakeryAdsSettings,
  getBakeryReport,
  getPublicBakeryAdsTags,
  getPublicStorefront,
  listBakeryAdSpend,
  recordBakeryAdSpend,
  restoreBakeryFromBackup,
  updateBakeryAdsSettings,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseAdSpendInput, parseBakeryAdsInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }

test('bakery tracking IDs stay tenant-scoped and public shop JSON omits them', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE, { seedSampleCatalog: true })
  const second = await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-ads',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  store.seedMembership({
    id: 'membership-manager-ads',
    bakeryId: first.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })

  const saved = await updateBakeryAdsSettings(store, owner, parseBakeryAdsInput({
    metaPixelId: '1234567890',
    googleAdsId: 'aw-123456789',
    googleConversionLabel: 'order_complete',
  }))
  assert.equal(saved.ads?.metaPixelId, '1234567890')
  assert.equal(saved.ads?.googleAdsId, 'AW-123456789')
  await updateBakeryAdsSettings(store, manager, parseBakeryAdsInput({
    metaPixelId: '1234567890',
    googleAdsId: 'AW-123456789',
    googleConversionLabel: 'order_complete',
  }), first.bakery.id)

  const employeeView = await getBakeryAdsSettings(store, employee, first.bakery.id)
  assert.equal(employeeView.metaPixelId, '1234567890')
  assert.equal(roleAllows('employee', 'write-ads'), false)
  await assert.rejects(
    () => updateBakeryAdsSettings(store, employee, parseBakeryAdsInput({ metaPixelId: '9999999999' }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(() => getBakeryAdsSettings(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryAdsSettings(store, null), WorkspaceAuthError)
  await assert.rejects(
    () => updateBakeryAdsSettings(store, otherOwner, parseBakeryAdsInput({ metaPixelId: '1111111111' }), first.bakery.id),
    WorkspaceForbiddenError
  )

  const otherAds = await getBakeryAdsSettings(store, otherOwner)
  assert.equal(otherAds.metaPixelId, '')
  const publicTags = await getPublicBakeryAdsTags(store, first.bakery.storefront.slug, 'shop')
  const otherTags = await getPublicBakeryAdsTags(store, second.bakery.storefront.slug, 'shop')
  assert.equal(publicTags.metaPixelId, '1234567890')
  assert.equal(otherTags.metaPixelId, '')
  assert.deepEqual(await getPublicBakeryAdsTags(store, 'missing-bakery-slug', 'shop'), {
    metaPixelId: '',
    googleAdsId: '',
    googleConversionLabel: '',
  })

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const shopPayload = JSON.stringify(shop)
  assert.equal(shopPayload.includes('1234567890'), false)
  assert.equal(shopPayload.includes('AW-123456789'), false)
  assert.equal(shopPayload.includes(first.bakery.id), false)
})

test('local ad spend updates the bakery report and stays off the public shop', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-spend',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const record = await recordBakeryAdSpend(store, owner, parseAdSpendInput({
    amountCents: 2500,
    spentOn: '2026-12-20',
    platform: 'meta',
    note: 'Local boost',
  }))
  assert.equal(record.amountCents, 2500)
  const employeeRecords = await listBakeryAdSpend(store, employee, first.bakery.id)
  assert.equal(employeeRecords.length, 1)
  await assert.rejects(
    () => recordBakeryAdSpend(store, employee, parseAdSpendInput({
      amountCents: 100,
      spentOn: '2026-12-21',
      platform: 'google',
      note: '',
    }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(() => listBakeryAdSpend(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => listBakeryAdSpend(store, null), WorkspaceAuthError)

  const report = await getBakeryReport(store, owner)
  const otherReport = await getBakeryReport(store, otherOwner)
  assert.equal(report.adSpend.status, 'ok')
  assert.equal(report.adSpend.cents, 2500)
  assert.equal(report.adSpend.recordCount, 1)
  assert.equal(otherReport.adSpend.cents, 0)

  const backup = await exportBakeryBackup(store, owner)
  assert.equal(backup.adSpend[0]?.amountCents, 2500)
  assert.equal(JSON.stringify(backup).includes('other@example.test'), false)

  await updateBakeryAdsSettings(store, owner, parseBakeryAdsInput({
    metaPixelId: '1234567890',
    googleAdsId: '',
    googleConversionLabel: '',
  }))
  const restoredSource = await exportBakeryBackup(store, owner)
  await updateBakeryAdsSettings(store, owner, parseBakeryAdsInput({
    metaPixelId: '',
    googleAdsId: '',
    googleConversionLabel: '',
  }))
  await restoreBakeryFromBackup(store, owner, {
    dryRun: false,
    confirm: first.bakery.storefront.slug,
    export: restoredSource,
  })
  const afterRestore = await getBakeryAdsSettings(store, owner)
  const spendAfterRestore = await listBakeryAdSpend(store, owner)
  assert.equal(afterRestore.metaPixelId, '1234567890')
  assert.equal(spendAfterRestore[0]?.amountCents, 2500)
})

test('tracking ID and spend parsers reject unsafe values', () => {
  assert.throws(() => parseBakeryAdsInput({ metaPixelId: 'abc' }), WorkspaceValidationError)
  assert.throws(() => parseBakeryAdsInput({ googleAdsId: '123' }), WorkspaceValidationError)
  assert.throws(() => parseBakeryAdsInput({ googleConversionLabel: 'has space' }), WorkspaceValidationError)
  assert.throws(() => parseBakeryAdsInput({ googleConversionLabel: 'lead' }), WorkspaceValidationError)
  assert.throws(() => parseAdSpendInput({ amountCents: 0, spentOn: '2026-12-20', platform: 'meta', note: '' }), WorkspaceValidationError)
  assert.throws(() => parseAdSpendInput({ amountCents: 100, spentOn: '2026-02-31', platform: 'meta', note: '' }), WorkspaceValidationError)
  assert.throws(() => parseAdSpendInput({ amountCents: 100, spentOn: '2026-12-20', platform: 'tiktok', note: '' }), WorkspaceValidationError)
  assert.equal(sanitizeBakeryAds({ metaPixelId: '<script>', googleAdsId: 'AW-1', googleConversionLabel: 'x' }).metaPixelId, '')
})

test('ads tags stay off without consent and off DoughForge demo pages', () => {
  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const demoShop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const demoSite = readFileSync(path.join(root, 'app/site/page.tsx'), 'utf8')
  const liveShop = readFileSync(path.join(root, 'app/shop/[slug]/page.tsx'), 'utf8')
  const liveSite = readFileSync(path.join(root, 'app/site/[slug]/page.tsx'), 'utf8')
  const tags = readFileSync(path.join(root, 'components/analytics/BakeryAdsTags.tsx'), 'utf8')
  const banner = readFileSync(path.join(root, 'components/analytics/MarketingConsentBanner.tsx'), 'utf8')

  assert.equal(marketingPixelsEnabled('denied'), false)
  assert.equal(bakeryAdsTagsShouldLoad(false, { metaPixelId: '1234567890', googleAdsId: '', googleConversionLabel: '' }), false)
  assert.equal(bakeryAdsTagsShouldLoad(true, { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' }), false)
  assert.equal(bakeryAdsTagsShouldLoad(true, { metaPixelId: '1234567890', googleAdsId: '', googleConversionLabel: '' }), true)

  assert.match(liveShop, /BakeryAdsTags/)
  assert.match(liveSite, /BakeryAdsTags/)
  assert.match(tags, /marketingPixelsEnabled/)
  assert.match(banner, /notifyMarketingConsentChanged/)
  assert.doesNotMatch(home, /BakeryAdsTags|facebook\.net|googletagmanager|gtag\(|fbq\(/)
  assert.doesNotMatch(demoShop, /BakeryAdsTags|facebook\.net|googletagmanager|gtag\(|fbq\(/)
  assert.doesNotMatch(demoSite, /BakeryAdsTags|facebook\.net|googletagmanager|gtag\(|fbq\(/)
})
