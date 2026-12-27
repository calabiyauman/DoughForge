import assert from 'node:assert/strict'
import test from 'node:test'
import { bakeryFor, now, product, propose, readTool, setRole, stores } from '../helpers/assistantFixture'
import { assistantTools, executeProposal, runTool } from '@/lib/assistant/tools'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { applyInventoryDelta } from '@/lib/workspace/inventory'
import {
  addIngredient, exportBakeryBackup, recordIngredientPurchase, recordIngredientWaste, restoreBakeryFromBackup, saveRecipe, updateIngredient,
} from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { parseInventoryEventInput } from '@/lib/workspace/validation'

async function seeded(store: WorkspaceStore) {
  const base = await bakeryFor(store)
  const { bakery, actor, ctx } = base
  const add = (name: string, onHandQuantity = 20) => store.createIngredient(bakery.id, { name, unit: 'g', onHandQuantity, costPerUnitCents: 2 }, now)
  const [flour, sugar, salt] = [await add('Flour'), await add('Sugar'), await add('Salt')]
  const item = await store.createCatalogItem(bakery.id, product(), now)
  const recipe = await saveRecipe(store, actor, {
    catalogItemId: item.id, yieldQuantity: 2, notes: 'PRIVATE method', ingredients: [{ ingredientId: flour.id, quantity: 30 }, { ingredientId: sugar.id, quantity: 5 }],
  }, bakery.id)
  const stockArgs = (kind: string, quantity: number, changes = {}) =>
    ({ kind, ingredientId: flour.id, unit: 'g', quantity, totalCostCents: null, occurredOn: null, note: null, ...changes })
  const stock = (kind: string, quantity: number, changes = {}) => propose(ctx, 'propose_stock_change', stockArgs(kind, quantity, changes))
  const recipeArgs = (changes: object) => ({ catalogItemId: item.id, yieldQuantity: null, setIngredients: null, removeIngredientIds: null, ...changes })
  const onHand = async () => (await store.getIngredient(flour.id))?.onHandQuantity
  return { ...base, add, flour, sugar, salt, item, recipe, stock, stockArgs, recipeArgs, onHand, events: () => store.listInventoryEvents(bakery.id) }
}

for (const [name, create] of stores) {
  test(`${name}: purchases and waste always leave an event that matches the stock change`, async () => {
    const { ctx, stock, onHand, events, flour } = await seeded(await create())
    const purchase = await stock('purchase', 100, { totalCostCents: 450, occurredOn: '2026-04-30', note: 'Spring order' })
    assert.match(purchase.preview, /purchase of 100 g "Flour" on 2026-04-30\.\nStock goes from 20 g to 120 g\.\nTotal cost: \$4\.50\. The saved cost per g stays at \$0\.02\.[\s\S]*Spring order/)
    assert.ok(!purchase.summary.includes('Spring order'))
    assert.deepEqual([await onHand(), (await events()).length], [20, 0])
    await executeProposal(ctx, purchase)
    await assert.rejects(executeProposal(ctx, purchase), WorkspaceValidationError)
    await executeProposal(ctx, await stock('waste', 15))
    assert.equal(await onHand(), 105)
    assert.deepEqual((await events()).map(row => [row.kind, row.quantity, row.costCents, row.ingredientId]).sort(), [['purchase', 100, 450, flour.id], ['waste', 15, null, flour.id]])
  })

  test(`${name}: waste above stock, wrong units, part amounts and future dates are refused with nothing saved`, async () => {
    const { ctx, stockArgs, onHand, events } = await seeded(await create())
    for (const args of [stockArgs('waste', 21), stockArgs('waste', 1, { unit: 'kg' }), stockArgs('waste', 1.5), stockArgs('waste', 0), stockArgs('waste', 1, { totalCostCents: 5 }),
      stockArgs('purchase', 1, { occurredOn: '2999-01-01' }), stockArgs('purchase', 1_000_000), stockArgs('adjust', 1), stockArgs('purchase', 1, { note: 'call 617-555-1234' })]) {
      await assert.rejects(runTool(ctx, 'propose_stock_change', args), WorkspaceValidationError)
    }
    assert.deepEqual([await onHand(), (await events()).length], [20, 0])
  })

  test(`${name}: stock that changes after the preview makes the proposal stale`, async () => {
    const { ctx, store, actor, bakery, flour, stock, onHand, events } = await seeded(await create())
    const proposals = [await stock('waste', 15), await stock('waste', 15)]
    const results = await Promise.allSettled(proposals.map(proposal => executeProposal(ctx, proposal)))
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.deepEqual([await onHand(), (await events()).length], [5, 1])
    const pending = await stock('purchase', 10)
    await recordIngredientPurchase(store, actor, { ingredientId: flour.id, kind: 'purchase', quantity: 1, costCents: null, occurredOn: '2026-05-01', note: '' }, bakery.id)
    await assert.rejects(executeProposal(ctx, pending), WorkspaceValidationError)
    assert.deepEqual([await onHand(), (await events()).length], [6, 2])
  })

  test(`${name}: simultaneous changes from the kitchen screen add up and never go below zero`, async () => {
    const { store, actor, bakery, flour, onHand, events } = await seeded(await create())
    const event = (kind: 'purchase' | 'waste', quantity: number) =>
      ({ ingredientId: flour.id, kind, quantity, costCents: null, occurredOn: '2026-05-01', note: '' })
    await Promise.all(Array.from({ length: 5 }, () => recordIngredientPurchase(store, actor, event('purchase', 10), bakery.id)))
    assert.equal(await onHand(), 70)
    const wasted = await Promise.allSettled(Array.from({ length: 5 }, () => recordIngredientWaste(store, actor, event('waste', 30), bakery.id)))
    assert.equal(wasted.filter(result => result.status === 'fulfilled').length, 2)
    assert.deepEqual([await onHand(), (await events()).length], [10, 7])
  })

  test(`${name}: editing the amount on hand leaves a matching record, and an untouched amount never undoes other changes`, async () => {
    const { store, actor, bakery, flour, onHand, events } = await seeded(await create())
    const edit = (onHandQuantity: number, correction = {}, changes = {}) =>
      updateIngredient(store, actor, flour.id, { name: 'Flour', unit: 'g', onHandQuantity, costPerUnitCents: 2, ...changes }, bakery.id, undefined, correction)
    assert.equal((await edit(20, { from: 20 }, { costPerUnitCents: 3 })).event, null)
    const { event } = await edit(12, { from: 20, reason: 'Friday count' })
    assert.deepEqual([event?.kind, event?.quantity, event?.costCents, event?.note], ['count_decrease', 8, null, 'From 20 g to 12 g. Friday count'])
    assert.equal((await edit(15)).event?.note, 'From 12 g to 15 g. Count correction')
    assert.deepEqual([await onHand(), (await events()).length], [15, 2])
    await recordIngredientPurchase(store, actor, { ingredientId: flour.id, kind: 'purchase', quantity: 100, costCents: null, occurredOn: '2026-05-01', note: '' }, bakery.id)
    // The form was opened at 15. Saving only a new cost keeps the purchase; a new amount is refused.
    await edit(15, { from: 15 }, { costPerUnitCents: 4 })
    assert.deepEqual([await onHand(), (await store.getIngredient(flour.id))?.costPerUnitCents], [115, 4])
    await assert.rejects(edit(10, { from: 15 }), /Stock changed to 115 g/)
    const results = await Promise.allSettled([edit(100), edit(90)])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    const change = (await events()).reduce((sum, row) => sum + applyInventoryDelta(0, row.kind, row.quantity), 20)
    assert.deepEqual([await onHand(), (await events()).length], [change, 4])
    const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
    await restoreBakeryFromBackup(store, actor, { dryRun: false, confirm: bakery.storefront.slug, export: backup })
    assert.equal((await events()).filter(row => row.kind === 'count_decrease').length, 2)
    for (const kind of ['count_increase', 'count_decrease']) assert.throws(() => parseInventoryEventInput({ ingredientId: flour.id, kind, quantity: 1, occurredOn: '2026-05-01' }), WorkspaceValidationError)
  })

  test(`${name}: a recipe edit changes only what was asked and keeps the other lines and notes`, async () => {
    const { ctx, store, bakery, item, flour, sugar, salt, recipe, recipeArgs } = await seeded(await create())
    const proposal = await propose(ctx, 'propose_recipe_change', recipeArgs({
      yieldQuantity: 4, setIngredients: [{ ingredientId: salt.id, quantity: 1, unit: 'g' }], removeIngredientIds: [sugar.id],
    }))
    assert.match(proposal.preview, /Yield: 2 to 4 per batch\nAdd 1 g "Salt"\nRemove "Sugar"\n1 other ingredient and the recipe notes stay the same/)
    await executeProposal(ctx, proposal)
    const saved = await store.getRecipeByCatalogItem(bakery.id, item.id)
    assert.deepEqual([saved?.id, saved?.yieldQuantity, saved?.notes, saved?.createdAt], [recipe.id, 4, 'PRIVATE method', recipe.createdAt])
    assert.deepEqual(saved?.ingredients.map(line => [line.ingredientId, line.quantity]), [[flour.id, 30], [salt.id, 1]])
    await assert.rejects(executeProposal(ctx, proposal), WorkspaceValidationError)
    for (const changes of [{}, { yieldQuantity: 4 }, { removeIngredientIds: [sugar.id] }, { removeIngredientIds: [flour.id, salt.id] },
      { setIngredients: [{ ingredientId: flour.id, quantity: 1, unit: 'kg' }] }, { setIngredients: [{ ingredientId: flour.id, quantity: 1, unit: 'g' }], removeIngredientIds: [flour.id] }]) {
      await assert.rejects(runTool(ctx, 'propose_recipe_change', recipeArgs(changes)), WorkspaceValidationError)
    }
  })

  test(`${name}: two recipe edits can't overwrite each other, and changed units are caught`, async () => {
    const { ctx, store, bakery, item, flour, sugar, recipeArgs } = await seeded(await create())
    const change = (quantity: number) => propose(ctx, 'propose_recipe_change', recipeArgs({ setIngredients: [{ ingredientId: flour.id, quantity, unit: 'g' }] }))
    const proposals = [await change(40), await change(50)]
    const results = await Promise.allSettled(proposals.map(proposal => executeProposal(ctx, proposal)))
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    const saved = await store.getRecipeByCatalogItem(bakery.id, item.id)
    assert.equal(saved?.ingredients.length, 2)
    await store.updateIngredient({ ...sugar, unit: 'kg' })
    await assert.rejects(change(60), WorkspaceValidationError)
  })

  test(`${name}: ingredient and recipe lists can be read past the first page`, async () => {
    const { ctx, store, bakery, add, item } = await seeded(await create())
    for (let index = 0; index < 42; index++) await add(`Spice ${String(index).padStart(2, '0')}`)
    type Stock = { total: number; pages: number; ingredients: Array<{ ingredientId: string }> }
    const pages = await Promise.all([1, 2, 3, 4].map(page => readTool<Stock>(ctx, 'list_inventory', { query: null, page })))
    assert.deepEqual(pages.map(page => [page.total, page.pages, page.ingredients.length]), [[45, 3, 20], [45, 3, 20], [45, 3, 5], [45, 3, 0]])
    assert.equal(new Set(pages.flatMap(page => page.ingredients.map(row => row.ingredientId))).size, 45)
    const everything = (await store.listIngredients(bakery.id)).slice(0, 40)
    const recipe = await store.getRecipeByCatalogItem(bakery.id, item.id)
    assert.ok(recipe)
    await store.saveRecipe({ ...recipe, ingredients: everything.map(row => ({ ingredientId: row.id, name: row.name, unit: row.unit, quantity: 1 })) })
    const { recipes } = await readTool<{ recipes: Array<{ catalogItemId: string; ingredients: unknown[] }> }>(ctx, 'list_recipes', { query: 'bun', page: 1 })
    assert.deepEqual([recipes[0].catalogItemId, recipes[0].ingredients.length], [item.id, 40])
  })

  test(`${name}: another bakery's stock and roles without permission are out of reach`, async () => {
    const { ctx, store, stock, stockArgs, recipeArgs, membership, onHand } = await seeded(await create())
    const pending = await stock('purchase', 5)
    const other = await bakeryFor(store, 'other')
    await assert.rejects(runTool(other.ctx, 'propose_stock_change', stockArgs('purchase', 5)), WorkspaceNotFoundError)
    await assert.rejects(runTool(other.ctx, 'propose_recipe_change', recipeArgs({ yieldQuantity: 9 })), WorkspaceNotFoundError)
    await assert.rejects(executeProposal(other.ctx, pending), WorkspaceNotFoundError)
    const employee = { ...ctx, membership: { ...membership, role: 'employee' as const } }
    assert.deepEqual(assistantTools(employee).filter(tool => tool.name.startsWith('propose_')).map(tool => tool.name), ['propose_campaign_draft', 'propose_waste', 'propose_order_ready'])
    for (const kind of ['purchase', 'waste']) await assert.rejects(runTool(employee, 'propose_stock_change', stockArgs(kind, 5)), WorkspaceForbiddenError)
    assert.equal(await onHand(), 20)
  })

  test(`${name}: employees can record waste, and nothing else about stock, in chat or in the kitchen`, async () => {
    const { ctx, store, bakery, flour, stock, membership, onHand, events, recipeArgs } = await seeded(await create())
    assert.ok(!assistantTools(ctx).some(tool => ['propose_waste', 'propose_order_ready'].includes(tool.name)))
    await setRole(store, membership, 'employee')
    const employee = { ...ctx, membership: { ...ctx.membership, role: 'employee' as const } }
    const waste = { ingredientId: flour.id, unit: 'g', quantity: 5, occurredOn: null, note: null }
    const proposal = await propose(employee, 'propose_waste', waste)
    assert.match(proposal.preview, /Record waste of 5 g "Flour"[\s\S]*Stock goes from 20 g to 15 g\./)
    await executeProposal(employee, proposal)
    assert.equal(await onHand(), 15)
    for (const extra of [{ kind: 'purchase' }, { totalCostCents: 5 }, { quantity: -5 }]) {
      await assert.rejects(runTool(employee, 'propose_waste', { ...waste, ...extra }), WorkspaceValidationError)
    }
    await assert.rejects(runTool(employee, 'propose_recipe_change', recipeArgs({ yieldQuantity: 9 })), WorkspaceForbiddenError)
    await assert.rejects(stock('purchase', 1), WorkspaceForbiddenError)

    const { actor } = employee
    const event = { ingredientId: flour.id, kind: 'purchase' as const, quantity: 2, costCents: 900, occurredOn: '2026-05-01', note: '' }
    // The kind inside the input is ignored: this records waste and drops the cost.
    await recordIngredientWaste(store, actor, event, bakery.id)
    assert.equal(await onHand(), 13)
    assert.deepEqual((await events()).map(row => [row.kind, row.costCents]), [['waste', null], ['waste', null]])
    await assert.rejects(recordIngredientPurchase(store, actor, event, bakery.id), WorkspaceForbiddenError)
    await assert.rejects(updateIngredient(store, actor, flour.id, { name: 'Flour', unit: 'g', onHandQuantity: 1 }, bakery.id), WorkspaceForbiddenError)
    await assert.rejects(addIngredient(store, actor, { name: 'New', unit: 'g', onHandQuantity: 1 }, bakery.id), WorkspaceForbiddenError)
    assert.equal(await onHand(), 13)
  })
}
