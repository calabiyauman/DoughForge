import assert from 'node:assert/strict'
import test from 'node:test'
import { costNanos, EXTRA_COSTS } from '../../lib/assistant/cost'
import { pricePlan, type Creative, type Research } from '../../lib/assistant/creative'
import { readResearch } from '../../lib/assistant/creativeServer'
import { handleAssistant, type AssistantDependencies } from '../../lib/assistant/handler'
import { MemoryAssistantState } from '../../lib/assistant/memoryState'
import type { Model } from '../../lib/assistant/responses'
import { assistantScope } from '../../lib/assistant/scope'
import { ideaCards } from '../../lib/trends/publicIdeas'
import { topicDraft } from '../../lib/workspace/marketing'
import { MemoryWorkspaceStore } from '../../lib/workspace/memoryStore'
import { copyHours, findInPaste, hoursFrom, placeFrom } from '../../lib/workspace/onboardingImport'
import { goalSummary, voiceDraft } from '../../lib/workspace/onboardingVoice'
import { SAMPLE_PILOT_FIXTURE } from '../../lib/workspace/pilotFixture'
import { completeOnboarding } from '../../lib/workspace/service'
import { changeSetup, readSetupChange, setupHref, setupView } from '../../lib/workspace/setupGuide'
import { defaultHours } from '../../lib/workspace/validation'
import { knownFor, validateSpecialties } from '../../public/bakery-specialties/preferences.js'

test('specialties are kept apart from the topics to follow', () => {
  const saved = validateSpecialties({ categories: ['Pies'], items: [], focusOnly: false, specialties: ['sourdough', 'Kolaches'] })
  assert.deepEqual(saved.specialties, ['Sourdough', 'Kolaches'])
  assert.deepEqual(saved.categories, ['Pies'])
  const older = validateSpecialties({ categories: ['Bread'], items: [], focusOnly: false })
  assert.equal('specialties' in older, false)
  assert.deepEqual(knownFor(older), ['Bread'])
  assert.throws(() => validateSpecialties({ categories: [], items: [], focusOnly: false, specialties: ['<b>'] }))
})

test('a pasted listing fills in the name, place, hours and contact details', () => {
  const found = findInPaste('Harbor Loaf Bakery\n12 Main St, Millford, MN 55000\n(555) 234-5678\nMonday\n7 AM–3 PM\nTuesday\n7 AM–3 PM\nWednesday\nClosed', 'google')
  assert.equal(found.name, 'Harbor Loaf Bakery')
  assert.deepEqual(found.place, { city: 'Millford', region: 'MN', zip: '55000' })
  assert.equal(found.hours?.[0].open, '07:00')
  assert.equal(found.hours?.[0].close, '15:00')
  assert.equal(found.hours?.[2].closed, true)
  assert.ok(found.details.phone)
  assert.ok(found.details.address)
  assert.equal(placeFrom('No place here'), null)
  assert.equal(hoursFrom('whenever'), null)
})

test('hours copy to other days', () => {
  const hours = defaultHours().map(entry => entry.day === 'monday' ? { ...entry, closed: false, open: '06:00', close: '12:00' } : entry)
  const copied = copyHours(hours, 'monday', 'weekdays')
  assert.ok(copied.slice(0, 5).every(entry => !entry.closed && entry.open === '06:00' && entry.close === '12:00'))
  assert.deepEqual(copied[5], hours[5])
  assert.equal(copyHours(hours, 'monday', 'sunday')[6].open, '06:00')
})

test('goals and voice helpers read naturally', () => {
  assert.match(goalSummary(40, 1200, 5), /\$30\.00 per order/)
  assert.equal(goalSummary(0, 100, 5), '')
  assert.match(voiceDraft('Warm', 'Harbor Loaf', 'Millford', ['Sourdough', 'Cookies']), /sourdough and cookies/)
})

test('the setup guide moves through its steps', () => {
  let state = { active: true, done: [], skipped: [] } as Parameters<typeof changeSetup>[0]
  assert.equal(setupView(state, ['profile']).next, 'details')
  state = changeSetup(state, { action: 'skip', step: 'details' })
  state = changeSetup(state, { action: 'done', step: 'specialties' })
  const view = setupView(state, ['profile'])
  assert.equal(view.finished, 3)
  assert.equal(view.next, 'connections')
  assert.equal(setupHref('specialties'), '/workspace/settings?setup=specialties#bakery-specialties')
  assert.equal(readSetupChange({ action: 'done', step: 'nope' }), null)
  assert.equal(changeSetup(state, { action: 'finish' }).active, false)
})

test('ideas and drafts work before there are products or sales', () => {
  const { ideas, live } = ideaCards(null, { categories: ['Bread'], items: [], focusOnly: false }, new Date('2026-12-29T12:00:00Z'))
  assert.equal(live, false)
  assert.equal(ideas.length, 6)
  assert.deepEqual(ideas.slice(0, 2).map(idea => idea.name), ['Sourdough', 'Bagels'])
  const draft = topicDraft({ title: 'Lemon bars', detail: '', plan: {}, bakery: 'Harbor Loaf' })
  assert.equal(draft.topic, 'Lemon bars')
  assert.match(draft.posts.facebook?.body ?? '', /Lemon bars/)
})

const research: Research = {
  description: 'Bright lemon bars.', category: 'Bars', yieldQuantity: 10, method: 'Bake and cool.',
  ingredients: [{ name: 'Flour', quantity: 200, unit: 'g', costCents: 100 }, { name: 'Butter', quantity: 100, unit: 'g', costCents: 400 }],
  packagingCents: 20, localLowCents: 300, localHighCents: 500, searched: true,
}

test('a product plan prices from its cost and local prices', () => {
  const area = { city: 'Millford', region: 'MN', timezone: 'America/Chicago' }
  const plan = pricePlan('lemon bars', research, [], area, false)
  assert.equal(plan.name, 'Lemon bars')
  assert.equal(plan.costCents, 70)
  assert.equal(plan.priceCents, 400)
  const costly = pricePlan('Cake', { ...research, localLowCents: 50, localHighCents: 60 }, [], area, false)
  assert.ok(costly.priceCents >= costly.costCents * 2)
  const read = readResearch({ ...research, description: 'See https://example.com now', ingredients: [...research.ingredients, research.ingredients[0]] }, true)
  assert.equal(read.ingredients.length, 2)
  assert.doesNotMatch(read.description, /example/)
  assert.equal(costNanos({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, extraNanos: EXTRA_COSTS.image }), EXTRA_COSTS.image)
})

const call = (name: string, args: object) => ({
  status: 'completed' as const, output_text: '',
  output: [{ type: 'function_call' as const, name, call_id: 'fc1', id: 'id', arguments: JSON.stringify(args) }],
})
const say = (text: string) => ({ status: 'completed' as const, output: [], output_text: text })

async function assistant(script: ReturnType<typeof call | typeof say>[]) {
  const workspace = new MemoryWorkspaceStore()
  const state = new MemoryAssistantState(workspace)
  const actor = { userId: 'owner', email: 'owner@example.test', name: 'Owner' }
  const { membership, bakery } = await completeOnboarding(workspace, actor, SAMPLE_PILOT_FIXTURE)
  const usage = { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 }
  const creative: Creative = {
    trends: async () => null,
    specialties: async () => ({ specialties: [], topics: [] }),
    research: async () => ({ research, usage }),
    search: async () => ({ findings: 'A market on Saturday.', searched: true, usage }),
    image: async () => ({ image: { type: 'image/jpeg', data: '/9j/AAAA' }, usage: { ...usage, extraNanos: EXTRA_COSTS.image } }),
  }
  const model: Model = async () => script.shift() ?? say('Done.')
  const deps: AssistantDependencies = {
    actor: async () => actor, workspace: async () => workspace, state: async () => state,
    orderEmails: async () => { throw new Error('unused') }, enabled: () => true, model: () => model, creative: () => creative,
  }
  const origin = 'https://bakery.test'
  const post = (body: unknown, actions = false) => handleAssistant(new Request(`${origin}/api/workspace/assistant${actions ? '/actions' : ''}`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-assistant-scope': assistantScope(membership) }, body: JSON.stringify(body),
  }), actions ? 'actions' : 'chat', deps)
  async function send(text: string, id?: string) {
    const response = await post({ type: id ? 'threads.add_user_message' : 'threads.create', params: { ...(id && { thread_id: id }), input: { content: [{ type: 'input_text', text }], attachments: [] } } })
    const events = (await response.text()).trim().split('\n\n').map(line => JSON.parse(line.slice(6)))
    const threadId: string = id ?? events[0].thread.id
    return { threadId, ...(await (await post({ type: 'list', threadId }, true)).json()) }
  }
  return { send, post, workspace, bakery, state }
}

test('a planned product is saved with its recipe only after the owner agrees', async () => {
  const keep = { priceCents: null, costCents: null, dailyCapacity: null, leadTimeHours: null }
  const { send, post, workspace, bakery } = await assistant([
    call('plan_product', { product: 'Lemon bars', ownerRecipe: null }), say('Here is the plan.'),
    call('propose_planned_product', keep),
  ])
  const first = await send('Add lemon bars')
  assert.equal(first.actions.length, 0)
  const second = await send('Looks good', first.threadId)
  assert.equal(second.actions.length, 1)
  assert.match(second.actions[0].preview, /price \$4\.00, cost \$0\.70/)
  const confirmed = await post({ type: 'confirm', threadId: first.threadId, id: second.actions[0].id }, true)
  assert.equal(confirmed.status, 200)
  const [item] = await workspace.listCatalog(bakery.id)
  assert.equal(item.priceCents, 400)
  assert.equal((await workspace.listRecipes(bakery.id))[0].ingredients.length, 2)
  assert.equal((await workspace.listIngredients(bakery.id)).length, 2)
})

test('generated images are kept with the chat and charged', async () => {
  const { send, state } = await assistant([call('generate_image', { description: 'A croissant', caption: 'Croissant', shape: 'square' })])
  const result = await send('Make an image')
  assert.deepEqual(result.images.map(({ caption, src }: { caption: string; src: string }) => [caption, src]), [['Croissant', 'data:image/jpeg;base64,/9j/AAAA']])
  const [row] = [...state.usage.values()]
  assert.ok(row.costNanos >= EXTRA_COSTS.image)
})
