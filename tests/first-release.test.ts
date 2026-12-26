import assert from 'node:assert/strict'
import test from 'node:test'
import { nextBakeryTask } from '../lib/workspace/dailyWork'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE, KAY_AND_ROSE_SAMPLE_CATALOG } from '../lib/workspace/pilotFixture'
import { addCatalogItem, completeOnboarding, generateCampaignDraft, updateStorefrontSettings } from '../lib/workspace/service'

const empty = { role: 'owner', products: 0, requests: [], campaigns: [], today: '2027-02-13' } as const

test('first task gives employees a writable path and owners the catalog', () => {
  assert.equal(nextBakeryTask(empty).href, '#catalog')
  assert.equal(nextBakeryTask({...empty, role: 'employee'}).href, '#manual-draft')
  assert.equal(nextBakeryTask({...empty, products: 1}).href, '#campaigns')
})

test('only reviewers are invited to approve a pending campaign', () => {
  const work = {...empty, products: 1, campaigns: [{status: 'approved'}, {status: 'draft'}]} as const
  assert.equal(nextBakeryTask({...work, role: 'manager'}).href, '#saved-drafts')
  assert.equal(nextBakeryTask({...work, role: 'employee'}).href, '#campaigns')
})

test('orders due in bakery time outrank incoming requests and marketing', () => {
  const work = {...empty, campaigns: [{status: 'draft'}], requests: [
    {status: 'requested', preferredDate: '2027-02-14'},
    {status: 'confirmed', preferredDate: '2027-02-14'},
    {status: 'completed', preferredDate: empty.today},
    {status: 'declined', preferredDate: empty.today},
    {status: 'waitlisted', preferredDate: empty.today},
  ]} as const
  assert.equal(nextBakeryTask(work).label, 'Review requests')
  assert.equal(nextBakeryTask({...work, role:'employee'}).label, 'View requests')
  const task = nextBakeryTask({...work, requests: [...work.requests,
    {status: 'ready', preferredDate: empty.today}, {status: 'confirmed', preferredDate:'2027-02-12'}]})
  assert.match(task.title, /^2 orders/)
  assert.equal(task.href, '/workspace/shop#requests')
})

test('draft links follow seasonal and shop availability and honor delivery-only items', async () => {
  const store = new MemoryWorkspaceStore()
  const actor = {userId:'test', name:'Test baker', email:'test@example.invalid'}
  const {bakery} = await completeOnboarding(store, actor, KAY_AND_ROSE_PILOT_FIXTURE)
  const item = await addCatalogItem(store, actor, {...KAY_AND_ROSE_SAMPLE_CATALOG[0], seasonal:true, fulfillment:'local_delivery'})
  const generate = async () => (await generateCampaignDraft(store, actor, {catalogItemId:item.id, ownerNote:''})).channels.map(c=>c.body)
  for (const body of await generate()) {
    assert.doesNotMatch(body, /\/shop\/|Pickup in/)
    assert.match(body, /Local delivery/)
  }
  const open = {...bakery.storefront, seasonalStartsOn:'2000-01-01',seasonalEndsOn:'2099-12-31'}
  await updateStorefrontSettings(store, actor, open)
  for (const body of await generate()) assert.ok(body.includes('/shop/'+bakery.storefront.slug))
  await updateStorefrontSettings(store, actor, {...open, shopAvailableUntil:'2001-01-01'})
  for (const body of await generate()) assert.doesNotMatch(body, /\/shop\//)
})
