import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceErrorResponse } from '../lib/workspace/http'
import { getWorkspaceConfig } from '../lib/workspace/config'
import { typedCents, typedNumber } from '../lib/workspace/typedNumber'
import { parseCatalogItemInput, parseIngredientInput, parseRecipeInput } from '../lib/workspace/validation'

// What a form sends, after JSON has turned anything like NaN into null.
const sent = (value: unknown) => JSON.parse(JSON.stringify(value))

test('amounts typed the way people write them are understood', () => {
  assert.equal(typedCents('$9.50'), 950)
  assert.equal(typedCents(' 1,200 '), 120_000)
  assert.equal(typedNumber('2,500'), 2500)
  assert.equal(parseCatalogItemInput(sent({ name: 'Rye', priceCents: typedCents('$9.50'), costCents: typedCents('$3') })).costCents, 300)
})

test('an amount we can’t read is refused, not saved as empty or zero', () => {
  const product = { name: 'Rye', priceCents: 950 }
  assert.throws(() => parseCatalogItemInput(sent({ ...product, costCents: typedCents('about 3') })), /^WorkspaceValidationError: Cost must be a dollar amount from \$0 to \$10,000\.$/)
  assert.throws(() => parseCatalogItemInput(sent({ ...product, priceCents: typedCents('nine') })), /Price must be a dollar amount/)
  assert.throws(() => parseIngredientInput(sent({ name: 'Flour', unit: 'lb', onHandQuantity: typedNumber('5 lb') })), /Amount on hand must be a whole number/)
  assert.throws(() => parseRecipeInput(sent({ catalogItemId: 'rye', yieldQuantity: 1, ingredients: [{ ingredientId: 'flour', quantity: typedNumber('half') }] })), /Amount must be a whole number/)
})

test('a missing setting is never named to the bakery', async () => {
  const log = console.error
  console.error = () => {}
  try {
    let caught: unknown
    try { getWorkspaceConfig({}) } catch (error) { caught = error }
    const response = workspaceErrorResponse(caught)
    assert.equal(response.status, 503)
    assert.equal((await response.json()).error, 'Your workspace isn’t available right now. Please try again later.')
  } finally {
    console.error = log
  }
})
