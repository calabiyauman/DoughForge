import assert from 'node:assert/strict'
import test from 'node:test'
import { createDemoWorld } from '../lib/demo/backend'
import { demoBrief } from '../lib/demo/brief'
import { allowDemoAi, readDemoQuestion, readDemoRecipe, recipeReply } from '../lib/demo/publicAi'

test('the demo brief stays on the sample bakery and leaves out contact details', async () => {
  const brief = await demoBrief(await createDemoWorld())
  assert.match(brief, /Sample Street Bakery/)
  assert.match(brief, /Exampleville/)
  assert.match(brief, /Sourdough loaf/)
  assert.match(brief, /Last 7 days/)
  assert.match(brief, /imported sales \$/)
  assert.match(brief, /DoughForge orders completed/)
  assert.doesNotMatch(brief, /@|555-/)
})

test('demo AI requests refuse empty or oversized questions', () => {
  assert.equal(readDemoQuestion({ question: '', brief: 'Sample', history: [] }), null)
  assert.equal(readDemoQuestion({ question: 'What sold?', brief: 'x'.repeat(6001), history: [] }), null)
  assert.deepEqual(readDemoQuestion({ question: ' What sold? ', brief: 'Sample bakery', history: [] })?.question, 'What sold?')
  assert.equal(readDemoRecipe({ notes: '' }), null)
  assert.equal(readDemoRecipe({ notes: 'Make rolls', current: { yieldQuantity: 0 } }), null)
  const draft = readDemoRecipe({ notes: 'Make 12 rolls', current: { yieldQuantity: 12, method: 'Bake.', ingredients: [{ name: 'Flour', unit: 'g', quantity: 250 }] } })
  assert.equal(draft?.current?.yieldQuantity, 12)
  assert.match(recipeReply(draft!.current!, true), /Updated/)
})

test('demo AI stops after the hourly limit', () => {
  const key = `test-${Date.now()}`
  for (let i = 0; i < 3; i++) assert.equal(allowDemoAi(key, 1_000, 3), true)
  assert.equal(allowDemoAi(key, 1_000, 3), false)
  assert.equal(allowDemoAi(key, 1_000 + 60 * 60_000, 3), true)
})
