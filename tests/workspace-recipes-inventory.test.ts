import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { scaledRecipeQuantity } from '../lib/workspace/inventory'
import {
  addCatalogItem,
  addIngredient,
  completeOnboarding,
  createPublicShopRequest,
  exportBakeryBackup,
  getProductionList,
  getPublicStorefront,
  getWorkspaceSnapshot,
  recordIngredientPurchase,
  recordIngredientWaste,
  saveRecipe,
  updateIngredient,
  updateShopRequestStatus,
} from '../lib/workspace/service'
import {
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import {
  parseIngredientInput,
  parseInventoryEventInput,
  parseRecipeInput,
  parseShopRequestInput,
} from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const manager: WorkspaceActor = { userId: 'user-manager', email: 'manager@example.test', name: 'Manager' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }

function later(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

function catalogItem(name: string) {
  return {
    name,
    priceCents: 2400,
    photoUrl: '',
    photoId: '',
    dailyCapacity: 12,
    leadTimeHours: 0,
    listedOnShop: true,
  }
}

test('owners can stock ingredients, record purchases and waste, and save one recipe per catalog item', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  store.seedMembership({
    id: 'membership-manager-kitchen',
    bakeryId: snapshot.bakery.id,
    userId: manager.userId,
    role: 'manager',
    createdAt: new Date().toISOString(),
  })

  const flour = await addIngredient(store, owner, parseIngredientInput({
    name: 'Flour',
    unit: 'g',
    onHandQuantity: 1000,
    costPerUnitCents: 1,
  }))
  await assert.rejects(
    () => addIngredient(store, owner, parseIngredientInput({ name: 'flour', unit: 'g', onHandQuantity: 0 })),
    WorkspaceValidationError
  )

  const purchased = await recordIngredientPurchase(store, manager, parseInventoryEventInput({
    ingredientId: flour.id,
    kind: 'purchase',
    quantity: 500,
    costCents: 400,
    occurredOn: later(0),
    note: 'Market bag',
  }))
  assert.equal(purchased.ingredient.onHandQuantity, 1500)
  assert.equal(purchased.event.kind, 'purchase')
  assert.equal(purchased.event.costCents, 400)

  await assert.rejects(
    () => recordIngredientWaste(store, owner, parseInventoryEventInput({
      ingredientId: flour.id,
      kind: 'waste',
      quantity: 2000,
      occurredOn: later(0),
      note: '',
    })),
    WorkspaceValidationError
  )

  const wasted = await recordIngredientWaste(store, owner, parseInventoryEventInput({
    ingredientId: flour.id,
    kind: 'waste',
    quantity: 100,
    occurredOn: later(0),
    note: 'Torn bag',
  }))
  assert.equal(wasted.ingredient.onHandQuantity, 1400)

  const cake = await addCatalogItem(store, owner, catalogItem('Kitchen cake'))
  const recipe = await saveRecipe(store, owner, parseRecipeInput({
    catalogItemId: cake.id,
    yieldQuantity: 2,
    notes: 'Half batch',
    ingredients: [
      { ingredientId: flour.id, quantity: 400 },
      { ingredientId: flour.id, quantity: 100 },
    ],
  }))
  assert.equal(recipe.ingredients.length, 1)
  assert.equal(recipe.ingredients[0]?.quantity, 500)
  const updated = await saveRecipe(store, owner, parseRecipeInput({
    catalogItemId: cake.id,
    yieldQuantity: 1,
    notes: 'One cake',
    ingredients: [{ ingredientId: flour.id, quantity: 250 }],
  }))
  assert.equal(updated.id, recipe.id)
  assert.equal(updated.yieldQuantity, 1)

  const backup = await exportBakeryBackup(store, owner)
  assert.equal(backup.ingredients[0]?.name, 'Flour')
  assert.equal(backup.recipes[0]?.catalogItemId, cake.id)
  assert.equal(backup.inventoryEvents.length, 2)
})

test('production lists scale recipes, show shortfalls, and confirming an order does not deduct stock', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const cake = await addCatalogItem(store, owner, catalogItem('Scaled cake'))
  const tart = await addCatalogItem(store, owner, catalogItem('Unscaled tart'))
  const butter = await addIngredient(store, owner, parseIngredientInput({
    name: 'SECRET BUTTER',
    unit: 'g',
    onHandQuantity: 200,
  }))
  await saveRecipe(store, owner, parseRecipeInput({
    catalogItemId: cake.id,
    yieldQuantity: 2,
    notes: '',
    ingredients: [{ ingredientId: butter.id, quantity: 100 }],
  }))

  const preferredDate = later(4)
  const cakeRequest = await createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
    customerName: 'Alex Baker',
    email: 'alex@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate,
    locationId: first.locations[0].id,
    notes: '',
    items: [{ catalogItemId: cake.id, quantity: 3 }],
  }))
  const tartRequest = await createPublicShopRequest(store, first.bakery.storefront.slug, parseShopRequestInput({
    customerName: 'Jamie Baker',
    email: 'jamie@example.test',
    phone: '',
    fulfillment: 'pickup',
    preferredDate,
    locationId: first.locations[0].id,
    notes: '',
    items: [{ catalogItemId: tart.id, quantity: 1 }],
  }))
  await updateShopRequestStatus(store, owner, cakeRequest.id, 'confirmed')
  await updateShopRequestStatus(store, owner, tartRequest.id, 'confirmed')

  const production = await getProductionList(store, owner, preferredDate)
  assert.equal(production.ingredients[0]?.quantityNeeded, 150)
  assert.equal(production.ingredients[0]?.shortfall, 0)
  assert.deepEqual(production.missingRecipes, ['Unscaled tart'])

  const afterConfirm = await getWorkspaceSnapshot(store, owner)
  assert.equal(afterConfirm?.ingredients[0]?.onHandQuantity, 200)

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  assert.equal(JSON.stringify(shop).includes('SECRET BUTTER'), false)
  assert.equal(JSON.stringify(shop).includes('onHandQuantity'), false)
})

test('employees can read inventory and other bakeries cannot write it', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-kitchen',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })
  const sugar = await addIngredient(store, owner, parseIngredientInput({
    name: 'Sugar',
    unit: 'g',
    onHandQuantity: 80,
  }))
  const cake = await addCatalogItem(store, owner, catalogItem('Staff cake'))

  const employeeView = await getWorkspaceSnapshot(store, employee, first.bakery.id)
  assert.equal(employeeView?.ingredients[0]?.name, 'Sugar')
  await assert.rejects(
    () => addIngredient(store, employee, parseIngredientInput({ name: 'Salt', unit: 'g', onHandQuantity: 10 }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => saveRecipe(store, employee, parseRecipeInput({
      catalogItemId: cake.id,
      yieldQuantity: 1,
      notes: '',
      ingredients: [{ ingredientId: sugar.id, quantity: 10 }],
    }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => recordIngredientPurchase(store, employee, parseInventoryEventInput({
      ingredientId: sugar.id,
      kind: 'purchase',
      quantity: 10,
      occurredOn: later(0),
      note: '',
    }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => updateIngredient(store, otherOwner, sugar.id, parseIngredientInput({ name: 'Hijack', unit: 'g', onHandQuantity: 1 }), first.bakery.id),
    WorkspaceForbiddenError
  )
  await assert.rejects(
    () => updateIngredient(store, otherOwner, sugar.id, parseIngredientInput({ name: 'Hijack', unit: 'g', onHandQuantity: 1 })),
    WorkspaceNotFoundError
  )
})

test('kitchen parsers and recipe scaling reject incomplete or fractional quantities', () => {
  assert.equal(scaledRecipeQuantity(100, 3, 2), 150)
  assert.throws(() => parseIngredientInput({ name: 'Flour', unit: 'gallon', onHandQuantity: 1 }), WorkspaceValidationError)
  assert.throws(() => parseRecipeInput({ catalogItemId: 'item-1', ingredients: [] }), WorkspaceValidationError)
  assert.throws(() => parseInventoryEventInput({ ingredientId: 'ing-1', kind: 'purchase', quantity: 1.5, occurredOn: later(0) }), WorkspaceValidationError)
  assert.throws(() => parseInventoryEventInput({ ingredientId: 'ing-1', kind: 'purchase', quantity: 1, occurredOn: '2026-02-31' }), WorkspaceValidationError)
})
