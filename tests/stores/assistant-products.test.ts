import assert from 'node:assert/strict'
import test from 'node:test'
import { bakeryFor, day, now, product, propose, readTool, stores } from '../helpers/assistantFixture'
import { FakeMongo } from '../helpers/FakeMongo'
import { assistantTools, executeProposal, runTool } from '@/lib/assistant/tools'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { catalogInputOf, updateCatalogItem, updateCatalogLocationCapacities } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'

async function seeded(store: WorkspaceStore) {
  const base = await bakeryFor(store)
  const { bakery, ctx, locations } = base
  const [main, harbor] = locations
  const item = await store.createCatalogItem(bakery.id, product({
    description: 'PRIVATE description', category: 'Rolls', occasion: 'Easter', priceNote: 'each', noticeLabel: 'Two days', fulfillment: 'pickup',
    seasonal: true, ctaLabel: 'Ask', photoUrl: 'https://example.test/bun.jpg', locationCapacities: { [main.id]: 7, [harbor.id]: 4 },
  }), now)
  const args = (changes: object) => ({ catalogItemId: item.id, priceCents: null, costCents: null, description: null, listedOnShop: null, capacities: null, ...changes })
  const change = (changes: object) => propose(ctx, 'propose_product_change', args(changes))
  const saved = async () => {
    const row = await store.getCatalogItem(item.id)
    assert.ok(row)
    return row
  }
  return { ...base, main, harbor, item, args, change, saved }
}

for (const [name, create] of stores) {
  test(`${name}: a price change keeps every other field and both locations`, async () => {
    const { ctx, item, change, saved } = await seeded(await create())
    const proposal = await change({ priceCents: 350 })
    assert.match(proposal.preview, /Change "Bun":\nPrice: \$3\.00 to \$3\.50\nEverything else stays the same\.$/)
    assert.equal((await saved()).priceCents, 300)
    await executeProposal(ctx, proposal)
    const { updatedAt, ...after } = await saved()
    assert.deepEqual({ ...after, updatedAt: item.updatedAt }, { ...item, priceCents: 350 })
    assert.notEqual(updatedAt, item.updatedAt)
    await assert.rejects(executeProposal(ctx, proposal), WorkspaceValidationError)
  })

  test(`${name}: a capacity change at one location shows and keeps the other`, async () => {
    const { ctx, main, harbor, change, saved } = await seeded(await create())
    const proposal = await change({ capacities: [{ locationId: harbor.id, dailyCapacity: 9 }] })
    assert.match(proposal.preview, /Daily capacity at "Main": stays 7\nDaily capacity at "Harbor": 4 to 9/)
    await executeProposal(ctx, proposal)
    assert.deepEqual((await saved()).locationCapacities, { [main.id]: 7, [harbor.id]: 9 })
    assert.match((await change({ capacities: [{ locationId: main.id, dailyCapacity: 0 }] })).preview, /"Main": 7 to no limit/)
  })

  test(`${name}: listing, and changing a listed product, warn that the public can see it`, async () => {
    const { ctx, change, saved } = await seeded(await create())
    const list = await change({ listedOnShop: true, priceCents: 0, description: 'Soft buns.\nBaked daily.' })
    assert.match(list.preview, /Show it on your public shop[\s\S]*Publicly visible: customers will see this product[\s\S]*seasonal window\.\nIts price is \$0\.00\./)
    assert.match(list.preview, /Replace the description with:\nSoft buns\.\nBaked daily\./)
    assert.ok(!list.summary.includes('Soft buns'))
    await executeProposal(ctx, list)
    assert.equal((await saved()).listedOnShop, true)
    assert.match((await change({ costCents: 90 })).preview, /Cost \(private\)[\s\S]*Publicly visible: this product is listed/)
    const hide = await change({ listedOnShop: false })
    assert.match(hide.preview, /Take it off your public shop[\s\S]*disappears from your public shop/)
    await executeProposal(ctx, hide)
    assert.equal((await saved()).listedOnShop, false)
  })

  test(`${name}: stale products are refused from chat and from the catalog form`, async () => {
    const { ctx, store, actor, bakery, item, main, change, saved } = await seeded(await create())
    const proposals = [await change({ priceCents: 400 }), await change({ priceCents: 500 })]
    const results = await Promise.allSettled(proposals.map(proposal => executeProposal(ctx, proposal)))
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)

    const input = catalogInputOf(await saved())
    await assert.rejects(updateCatalogItem(store, actor, item.id, { ...input, priceCents: 1 }, bakery.id, { updatedAt: item.updatedAt }), WorkspaceValidationError)
    const pending = await change({ costCents: 5 })
    await updateCatalogLocationCapacities(store, actor, item.id, { [main.id]: 3 }, bakery.id)
    await assert.rejects(executeProposal(ctx, pending), WorkspaceValidationError)

    const both = await Promise.allSettled([1, 2].map(costCents => updateCatalogItem(store, actor, item.id, { ...input, costCents }, bakery.id)))
    assert.ok(both.some(result => result.status === 'fulfilled'))
    const current = await saved()
    await updateCatalogItem(store, actor, item.id, { ...catalogInputOf(current), priceCents: 777 }, bakery.id, { updatedAt: current.updatedAt })
    assert.equal((await saved()).priceCents, 777)
  })

  test(`${name}: bad, empty and contact-bearing changes are refused`, async () => {
    const { ctx, main, args, saved, item } = await seeded(await create())
    for (const changes of [{}, { priceCents: 300 }, { priceCents: -1 }, { priceCents: 1.5 }, { listedOnShop: 'yes' }, { description: 'Email me at a@example.test' },
      { capacities: [{ locationId: 'elsewhere', dailyCapacity: 1 }] }, { capacities: [{ locationId: main.id, dailyCapacity: 1 }, { locationId: main.id, dailyCapacity: 2 }] },
      { capacities: [{ locationId: main.id, dailyCapacity: 7 }] }, { name: 'Renamed' }]) {
      await assert.rejects(runTool(ctx, 'propose_product_change', args(changes)), WorkspaceValidationError)
    }
    assert.deepEqual(await saved(), item)
  })

  test(`${name}: another bakery's products and roles without permission are out of reach`, async () => {
    const { ctx, store, membership, args, change, saved } = await seeded(await create())
    const pending = await change({ priceCents: 999 })
    const other = await bakeryFor(store, 'other')
    await assert.rejects(runTool(other.ctx, 'propose_product_change', args({ priceCents: 1 })), WorkspaceNotFoundError)
    await assert.rejects(executeProposal(other.ctx, pending), WorkspaceNotFoundError)
    const employee = { ...ctx, membership: { ...membership, role: 'employee' as const } }
    assert.ok(!assistantTools(employee).some(tool => tool.name === 'propose_product_change'))
    await assert.rejects(runTool(employee, 'propose_product_change', args({ priceCents: 1 })), WorkspaceForbiddenError)
    assert.equal((await saved()).priceCents, 300)
  })

  test(`${name}: products can be read past the first page`, async () => {
    const { ctx, store, bakery, main } = await seeded(await create())
    for (let index = 0; index < 33; index++) await store.createCatalogItem(bakery.id, product({ name: `Tart ${String(index).padStart(2, '0')}` }), now)
    type Page = { total: number; pages: number; products: Array<{ name: string }> }
    for (const [tool, args] of [['list_catalog', { query: null }], ['get_capacity', { query: null, date: day, locationId: main.id }]] as const) {
      const pages = await Promise.all([1, 2, 3, 4].map(page => readTool<Page>(ctx, tool, { ...args, page })))
      assert.deepEqual(pages.map(page => [page.total, page.pages, page.products.length]), [[34, 3, 15], [34, 3, 15], [34, 3, 4], [34, 3, 0]])
      assert.equal(new Set(pages.flatMap(page => page.products.map(row => row.name))).size, 34)
    }
  })
}

test('Mongo (fake): products saved before newer fields existed can still be changed', async () => {
  const mongo = new FakeMongo()
  const store = new MongoWorkspaceStore(mongo.db)
  const { ctx, item, change, saved } = await seeded(store)
  const [doc] = mongo.collection('catalog').docs
  for (const key of ['costCents', 'locationCapacities', 'ctaLabel', 'seasonal']) delete doc[key]
  await executeProposal(ctx, await change({ priceCents: 350 }))
  assert.deepEqual([(await saved()).priceCents, (await saved()).name, (await saved()).id], [350, 'Bun', item.id])
})
