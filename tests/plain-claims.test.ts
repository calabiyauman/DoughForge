import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createSampleBakery } from '../lib/demo/sample'
import { DEMO_SHOP_STOREFRONT } from '../lib/workspace/demoShop'
import { SAMPLE_ONBOARDING } from '../lib/workspace/sampleOnboarding'

const read = (file: string) => readFileSync(file, 'utf8')

test('the sample shop is the demo bakery, with made-up places and buttons that say what they do', async () => {
  const { store, membership } = await createSampleBakery()
  const bakery = await store.getBakery(membership.bakeryId)
  const places = (rows: { name: string; city: string; region: string }[]) => rows.map(({ name, city, region }) => [name, city, region])
  assert.equal(DEMO_SHOP_STOREFRONT.bakery.name, bakery?.name)
  assert.equal(DEMO_SHOP_STOREFRONT.bakery.timezone, bakery?.timezone)
  assert.deepEqual(places(DEMO_SHOP_STOREFRONT.bakery.locations), places(await store.listLocations(membership.bakeryId)))
  assert.doesNotMatch(JSON.stringify(DEMO_SHOP_STOREFRONT), /Johnsonburg|\bKane\b|Kay (?:&|and) Rose/)
  assert.deepEqual([...new Set(DEMO_SHOP_STOREFRONT.catalog.map(({ ctaLabel }) => ctaLabel))], ['Add to request'])
  assert.match(read('components/shop/ShopClient.tsx'), /Flavor, colors, message and size<textarea/)
})

test('filling in a sample bakery during setup uses the made-up demo bakery', () => {
  const { name, timezone, locations } = DEMO_SHOP_STOREFRONT.bakery
  assert.equal(SAMPLE_ONBOARDING.name, name)
  assert.equal(SAMPLE_ONBOARDING.timezone, timezone)
  assert.deepEqual(SAMPLE_ONBOARDING.locations, locations.map(({ name, city, region }) => ({ name, city, region })))
  const form = read('components/workspace/WorkspaceOnboardingForm.tsx')
  assert.match(form, /setLocations\(SAMPLE_ONBOARDING\.locations/)
  assert.doesNotMatch(form, /pilotFixture/)
})

test('pages that help write posts say Facebook posts need approval and Instagram posts are shared by hand', () => {
  for (const file of ['app/page.tsx', 'components/demo/DemoSection.tsx', 'app/workspace/campaigns/page.tsx']) {
    assert.match(read(file), /Facebook posts go out only after you review and approve them\. Instagram posts are copied and shared by hand\./, file)
  }
})

test('Popular now names its sources, and Videos doesn’t pass a country off as an audience', () => {
  assert.match(read('components/trends/PopularTopics.tsx'), /From Wikipedia views and Mastodon and Hacker News posts worldwide[^<]*Facebook, Instagram and TikTok aren’t included/)
  const videos = read('components/trends/BakeryVideos.tsx')
  assert.match(videos, /choose\('Can be watched in'/)
  assert.doesNotMatch(videos, /choose\('Country'/)
})

test('Recipe Lab says who watches the video', () => {
  const lab = read('components/recipe-lab/Lab.tsx')
  assert.match(lab, /Watch the video and note what you see\./)
  assert.match(lab, /DoughForge doesn’t watch the video\./)
})
