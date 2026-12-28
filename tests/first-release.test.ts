import assert from 'node:assert/strict'
import test from 'node:test'
import { greeting, todayItems } from '../lib/workspace/dailyWork'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE, KAY_AND_ROSE_SAMPLE_CATALOG } from '../lib/workspace/pilotFixture'
import type { Campaign } from '../lib/workspace/types'
import { addCatalogItem, completeOnboarding, generateCampaignDraft, updateStorefrontSettings } from '../lib/workspace/service'

const empty: Parameters<typeof todayItems>[0] = { role: 'owner', requests: [], campaigns: [], recipes: [], ingredients: [], today: '2027-02-13' }
type Work = (typeof empty)['requests'][number]
const campaign = (changes: Partial<Campaign>): Campaign =>
  ({ id: 'c', bakeryId: 'b', title: 'Buns', detail: 'Fresh.', status: 'draft', createdBy: 'u', createdAt: '', updatedAt: '', ...changes })
const order = (status: Work['status'], preferredDate: string, quantity = 1): Work =>
  ({ status, preferredDate, items: [{ catalogItemId: 'bun', name: 'Bun', quantity }] })

test('Today is empty when nothing needs anyone', () => {
  assert.deepEqual(todayItems(empty), [])
  const settled = ['completed', 'declined', 'waitlisted'] as const
  assert.deepEqual(todayItems({ ...empty, campaigns: [campaign({ status: 'approved', plannedOn: '2027-02-14' })], requests: settled.map(status => order(status, empty.today)) }), [])
})

test('Today lists overdue and due orders before new requests and drafts, each with its page', () => {
  const work = { ...empty, campaigns: [campaign({ plannedOn: '2027-02-28' })], requests: [
    order('requested', '2027-02-14'), order('confirmed', '2027-02-14'), order('ready', empty.today), order('confirmed', '2027-02-12'),
  ] }
  const items = todayItems(work)
  assert.deepEqual(items.map(({ id, area, href }) => [id, area, href]), [
    ['overdue', 'orders', '/workspace/shop#requests'], ['due', 'orders', '/workspace/shop#requests'],
    ['requests', 'orders', '/workspace/shop#requests'], ['drafts', 'marketing', '/workspace/campaigns#saved-drafts'],
    ['reminders', 'marketing', '/workspace/calendar#reminders'],
  ])
  assert.match(items[1].text, /^1 order due today$/)
  // Employees can't approve drafts, so they aren't asked to.
  assert.ok(!todayItems({ ...work, role: 'employee' }).some(({ id }) => id === 'drafts'))
  assert.ok(todayItems({ ...work, role: 'manager' }).some(({ id }) => id === 'drafts'))
})

test('Today says what is planned for today, and stops asking once a reminder is put off', () => {
  const campaigns = [campaign({ plannedOn: empty.today, status: 'approved' }), campaign({ id: 'd', plannedOn: '2027-02-16', photoId: 'p' })]
  const items = todayItems({ ...empty, campaigns })
  assert.equal(items.find(({ id }) => id === 'planned')?.text, '1 post planned for today')
  assert.ok(items.some(({ id }) => id === 'reminders'))
  assert.ok(!todayItems({ ...empty, campaigns, reminderAnswers: [{ key: 'price:d', until: '2027-02-15' }] }).some(({ id }) => id === 'reminders'))
})

test('low stock counts only what confirmed orders need in the next week', () => {
  const at = '2027-01-01T00:00:00.000Z'
  const kitchen = {
    ingredients: [{ id: 'flour', bakeryId: 'b', name: 'Flour', unit: 'g' as const, onHandQuantity: 500, costPerUnitCents: null, createdAt: at, updatedAt: at }],
    recipes: [{
      id: 'r', bakeryId: 'b', catalogItemId: 'bun', catalogItemName: 'Bun', yieldQuantity: 1, notes: '', createdAt: at, updatedAt: at,
      ingredients: [{ ingredientId: 'flour', name: 'Flour', unit: 'g' as const, quantity: 100 }],
    }],
  }
  const stock = (...requests: Work[]) => todayItems({ ...empty, ...kitchen, requests }).find(({ id }) => id === 'stock')
  assert.equal(stock(order('confirmed', '2027-02-14', 5)), undefined)
  // Two orders share the same flour.
  assert.match(stock(order('confirmed', '2027-02-14', 3), order('confirmed', '2027-02-15', 3))?.text ?? '', /Not enough Flour/)
  // Already made, not confirmed, or too far away.
  assert.equal(stock(order('ready', '2027-02-14', 9), order('requested', '2027-02-14', 9), order('confirmed', '2027-03-14', 9)), undefined)
})

test('the greeting follows the bakery’s clock', () => {
  const now = new Date('2027-02-13T14:00:00Z')
  assert.equal(greeting(now, 'America/New_York'), 'Good morning')
  assert.equal(greeting(now, 'Europe/London'), 'Good afternoon')
  assert.equal(greeting(now, 'Asia/Tokyo'), 'Good evening')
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
