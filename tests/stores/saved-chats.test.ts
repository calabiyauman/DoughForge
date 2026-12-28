import assert from 'node:assert/strict'
import test from 'node:test'
import { bakeryBudgetUsd, setBakeryBudget } from '@/lib/admin/budget'
import { setBakerySuspended } from '@/lib/admin/suspension'
import { CHAT_RETENTION_MONTHS, MAX_CHAT_MESSAGES, MAX_SAVED_CHATS } from '@/lib/assistant/chats'
import { handleAssistant, type AssistantDependencies } from '@/lib/assistant/handler'
import { MemoryAssistantState } from '@/lib/assistant/memoryState'
import { createAssistantState } from '@/lib/assistant/mongo'
import type { Model } from '@/lib/assistant/responses'
import { assistantScope } from '@/lib/assistant/scope'
import { advance, message, newThread, ownerOf, type AssistantState } from '@/lib/assistant/state'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { exportBakeryBackup } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Membership, WorkspaceActor } from '@/lib/workspace/types'
import { bakeryFor, setRole } from '../helpers/assistantFixture'
import { FakeMongo } from '../helpers/FakeMongo'

const origin = 'https://bakery.test'
type Backend = { store: WorkspaceStore; state: AssistantState; mongo?: FakeMongo }
const backends: Array<[string, () => Promise<Backend>]> = [
  ['memory', async () => {
    const store = new MemoryWorkspaceStore()
    return { store, state: new MemoryAssistantState(store) }
  }],
  ['Mongo (fake)', async () => {
    const mongo = new FakeMongo()
    return { mongo, store: new MongoWorkspaceStore(mongo.db), state: createAssistantState(mongo.db, 1_000) }
  }],
]

const reply = (text: string): Awaited<ReturnType<Model>> => ({ status: 'completed', output: [], output_text: text })
const tool = (name: string, args: object): Awaited<ReturnType<Model>> => ({
  status: 'completed', output_text: '', output: [{ type: 'function_call', name, call_id: 'c1', id: 'f1', arguments: JSON.stringify(args) }],
})

async function setup(create: () => Promise<Backend>) {
  const backend = await create()
  const { store, state } = backend
  const owner = await bakeryFor(store)
  let model: Model = async () => reply('Here you go.')
  const sent: string[] = []

  function person(actor: WorkspaceActor, membership: Membership) {
    const deps: AssistantDependencies = {
      actor: async () => actor, workspace: async () => store, state: async () => state,
      orderEmails: async () => { throw new Error('not used') }, enabled: () => true,
      model: () => async (body, signal) => { sent.push(JSON.stringify(body.input)); return model(body, signal) },
    }
    const post = (body: object, endpoint: 'chat' | 'actions' = 'chat', page = '/workspace') => handleAssistant(new Request(`${origin}/api`, {
      method: 'POST', body: JSON.stringify(body),
      headers: { origin, 'content-type': 'application/json', 'x-assistant-scope': assistantScope(membership), 'x-assistant-page': page },
    }), endpoint, deps)
    const list = async () => (await (await post({ type: 'threads.list', params: { limit: 100 } })).json()).data as Array<{
      id: string; title: string; metadata: { area: string; areaChosen: boolean; pinned: boolean }
    }>
    async function say(text: string, id?: string, page?: string) {
      const input = { content: [{ type: 'input_text', text }], attachments: [], quoted_text: '', inference_options: {} }
      const response = await post(id ? { type: 'threads.add_user_message', params: { thread_id: id, input } } : { type: 'threads.create', params: { input } }, 'chat', page)
      if (response.ok) assert.doesNotMatch(await response.text(), /"type":"error"/)
      return response
    }
    return { post, list, say }
  }

  async function join(userId: string) {
    const membership: Membership = { ...owner.membership, id: `m-${userId}`, userId, role: 'manager' }
    if (store instanceof MemoryWorkspaceStore) store.seedMembership(membership)
    else await backend.mongo!.collection('memberships').insertOne({ ...membership })
    return person({ userId, name: userId, email: `${userId}@example.test` }, membership)
  }

  return { ...backend, owner, me: person(owner.actor, owner.membership), join, person, sent, answerWith: (next: Model) => { model = next } }
}

for (const [name, create] of backends) {
  test(`${name}: a chat can be listed, reopened, continued, renamed, pinned, labeled and deleted`, async () => {
    const { me } = await setup(create)
    await me.say('What do we bake for Saturday?')
    const [first] = await me.list()
    assert.equal(first.title, 'What do we bake for Saturday?')
    const open = async () => (await (await me.post({ type: 'threads.get_by_id', params: { thread_id: first.id } })).json()).items.data.length
    assert.equal(await open(), 2)
    await me.say('And Sunday?', first.id)
    assert.equal(await open(), 4)

    assert.equal((await me.post({ type: 'threads.update', params: { thread_id: first.id, title: ' Weekend bake ' } })).status, 200)
    assert.equal((await me.post({ type: 'threads.update', params: { thread_id: first.id, title: ' ' } })).status, 422)
    assert.equal((await me.post({ type: 'organize', threadId: first.id, pinned: true }, 'actions')).status, 200)
    assert.equal((await me.post({ type: 'organize', threadId: first.id, area: 'purple' }, 'actions')).status, 400)
    const [changed] = await me.list()
    assert.deepEqual([changed.title, changed.metadata.pinned], ['Weekend bake', true])

    await me.say('Another one')
    assert.equal((await me.post({ type: 'threads.delete', params: { thread_id: first.id } })).status, 200)
    assert.equal((await me.post({ type: 'threads.get_by_id', params: { thread_id: first.id } })).status, 404)
    assert.deepEqual((await me.list()).map(({ title }) => title), ['Another one'])
  })

  test(`${name}: nobody else can list, open, change or delete a chat, and "delete all" is only your own`, async () => {
    const { me, join, person, store } = await setup(create)
    await me.say('My private question')
    const [{ id }] = await me.list()
    const colleague = await join('colleague')
    const stranger = await bakeryFor(store, 'stranger')
    for (const other of [colleague, person(stranger.actor, stranger.membership)]) {
      await other.say('Their own')
      assert.deepEqual((await other.list()).map(({ title }) => title), ['Their own'])
      for (const [body, endpoint] of [
        [{ type: 'threads.get_by_id', params: { thread_id: id } }, 'chat'], [{ type: 'items.list', params: { thread_id: id } }, 'chat'],
        [{ type: 'threads.update', params: { thread_id: id, title: 'Mine now' } }, 'chat'], [{ type: 'threads.delete', params: { thread_id: id } }, 'chat'],
        [{ type: 'organize', threadId: id, area: 'sales' }, 'actions'], [{ type: 'list', threadId: id }, 'actions'],
      ] as const) assert.equal((await other.post(body, endpoint)).status, 404, body.type)
      assert.equal((await other.say('Hello', id)).status, 404)
      assert.equal((await other.post({ type: 'delete-all' }, 'actions')).status, 200)
      assert.equal((await other.list()).length, 0)
    }
    assert.deepEqual((await me.list()).map(({ title }) => title), ['My private question'])
    assert.equal((await me.post({ type: 'delete-all' }, 'actions')).status, 200)
    assert.equal((await me.list()).length, 0)
  })

  test(`${name}: the area follows the page and the tools, and a chosen one sticks`, async () => {
    const { me, answerWith } = await setup(create)
    await me.say('Hello', undefined, '/workspace/kitchen')
    assert.equal((await me.list())[0].metadata.area, 'kitchen')

    let calls = 0
    const useCatalog = () => { calls = 0; answerWith(async () => calls++ ? reply('Three products.') : tool('list_catalog', { query: null, page: 1 })) }
    await me.post({ type: 'delete-all' }, 'actions')
    useCatalog()
    await me.say('What do I sell?')
    const [{ id, metadata }] = await me.list()
    assert.deepEqual([metadata.area, metadata.areaChosen], ['products', false])

    await me.post({ type: 'organize', threadId: id, area: 'general' }, 'actions')
    useCatalog()
    await me.say('And now?', id)
    const [after] = await me.list()
    assert.deepEqual([after.metadata.area, after.metadata.areaChosen], ['general', true])
  })

  test(`${name}: an old proposal can't be confirmed after it expires, is replaced or is used`, async t => {
    const { me, answerWith, store, owner } = await setup(create)
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-01T12:00:00Z') })
    const propose = () => answerWith(async () => tool('propose_campaign_draft', { title: 'Buns', detail: 'Fresh buns.', plannedOn: null }))
    const pending = async (id: string) => (await (await me.post({ type: 'list', threadId: id }, 'actions')).json())
    const drafts = async () => (await store.listCampaigns(owner.bakery.id)).length
    propose()
    await me.say('Draft a post')
    const [{ id }] = await me.list()
    const first = (await pending(id)).actions[0]
    t.mock.timers.setTime(Date.parse('2027-03-01T12:06:00Z'))
    const expired = await pending(id)
    assert.deepEqual([expired.actions.length, expired.history.map((entry: { outcome: string }) => entry.outcome)], [0, ['expired']])
    assert.equal((await me.post({ type: 'confirm', threadId: id, id: first.id }, 'actions')).status, 404)

    propose()
    await me.say('Try again', id)
    const second = (await pending(id)).actions[0]
    assert.equal((await me.post({ type: 'confirm', threadId: id, id: first.id }, 'actions')).status, 404)
    assert.equal((await me.post({ type: 'confirm', threadId: id, id: second.id }, 'actions')).status, 200)
    assert.equal((await me.post({ type: 'confirm', threadId: id, id: second.id }, 'actions')).status, 404)
    assert.equal(await drafts(), 1)

    // Months later the chat opens with its history and nothing to confirm.
    t.mock.timers.setTime(Date.parse('2027-09-01T12:00:00Z'))
    const later = await pending(id)
    assert.deepEqual([later.actions.length, later.history.map((entry: { outcome: string }) => entry.outcome)], [0, ['expired', 'saved']])
    assert.equal(await drafts(), 1)
  })

  test(`${name}: chats expire 12 months after the last message, whatever else is done to them`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-15T12:00:00Z') })
    const { me } = await setup(create)
    await me.say('Keep this')
    const [{ id }] = await me.list()
    t.mock.timers.setTime(Date.parse('2027-06-15T12:00:00Z'))
    await me.post({ type: 'threads.update', params: { thread_id: id, title: 'Renamed' } })
    await me.post({ type: 'threads.get_by_id', params: { thread_id: id } })
    assert.equal(CHAT_RETENTION_MONTHS, 12)
    t.mock.timers.setTime(Date.parse('2028-01-15T11:59:00Z'))
    assert.equal((await me.list()).length, 1)
    t.mock.timers.setTime(Date.parse('2028-01-15T12:01:00Z'))
    assert.equal((await me.list()).length, 0)
    const gone = await me.say('Still there?', id)
    assert.equal(gone.status, 404)
    assert.match((await gone.json()).error, /deleted or has expired/)
  })

  test(`${name}: full chats and a full list are refused with a clear message, and old messages stay out of the request`, async () => {
    const { me, state, owner, sent } = await setup(create)
    const who = ownerOf(owner.membership)
    const long = newThread(who, 'Long chat')
    await state.create(long)
    const messages = Array.from({ length: MAX_CHAT_MESSAGES - 2 }, (_, index) => message(index % 2 ? 'assistant' : 'user', `Old message ${index}`))
    messages[messages.length - 2] = message('user', 'Reach me at someone@example.com')
    await advance(state, long, { messages })
    assert.equal((await me.say('One more', long._id)).status, 200)
    const [request] = sent
    assert.doesNotMatch(request, /Old message 5"|someone@example/)
    assert.ok(request.length < 4_000)
    const full = await me.say('And another', long._id)
    assert.equal(full.status, 422)
    assert.match((await full.json()).error, /chat is full/)

    for (let index = 1; index < MAX_SAVED_CHATS; index++) {
      const thread = newThread(who, `Chat ${index}`)
      await state.create(thread)
      await advance(state, thread, { messages: [message('user', 'Hi')] })
    }
    const many = await me.say('One too many')
    assert.equal(many.status, 422)
    assert.match((await many.json()).error, /200 saved chats/)
    assert.equal(sent.length, 1)
  })

  test(`${name}: losing the membership ends access, a new role keeps the chats, and backups leave them out`, async () => {
    const { me, owner, store, state, mongo } = await setup(create)
    await me.say('Something private')
    assert.doesNotMatch(JSON.stringify(await exportBakeryBackup(store, owner.actor)), /Something private|Here you go/)
    await setRole(store, owner.membership, 'manager')
    assert.equal((await me.list()).length, 1)

    if (mongo) {
      await setBakerySuspended(mongo.db, owner.bakery.id, true)
      assert.ok((await me.post({ type: 'threads.list', params: {} })).status >= 400)
      await setBakerySuspended(mongo.db, owner.bakery.id, false)
      assert.equal((await me.list()).length, 1)
      await mongo.collection('memberships').deleteMany({ userId: owner.actor.userId })
    } else {
      store.findMembershipsByUser = async () => []
      store.findMembership = async () => null
    }
    assert.equal((await me.post({ type: 'threads.list', params: {} })).status, 403)
    assert.equal((await me.say('Hello?')).status, 403)
    await store.deleteBakeryTenant(owner.bakery.id)
    assert.equal((await state.list(ownerOf(owner.membership))).length, 0)
  })
}

test('a bakery’s own AI budget replaces the standard one, and nothing is sent when it can’t be read', async t => {
  t.mock.method(console, 'error', () => {})
  const { me, mongo, owner, state, sent } = await setup(backends[1][1])
  assert.ok(mongo)
  // $0.02 spent this month.
  await state.addUsage(owner.bakery.id, { inputTokens: 0, cachedInputTokens: 0, outputTokens: 40_000 })
  assert.equal((await me.say('Hello')).status, 200)
  await setBakeryBudget(mongo.db, owner.bakery.id, 0.01)
  assert.equal(await bakeryBudgetUsd(mongo.db, owner.bakery.id), 0.01)
  const over = await me.say('Hello')
  assert.equal(over.status, 429)
  assert.match((await over.json()).error, /assistant budget for this month/)
  // Saved chats still open.
  assert.equal((await me.list()).length, 1)
  await setBakeryBudget(mongo.db, owner.bakery.id, 5)
  assert.equal((await me.say('Hello')).status, 200)

  const collection = mongo.collection.bind(mongo)
  const store = new MongoWorkspaceStore(mongo.db)
  mongo.collection = name => {
    if (name === 'bakeryControls') throw new Error('private database detail')
    return collection(name)
  }
  assert.ok(store)
  assert.equal(await state.takeTurn(ownerOf(owner.membership)), 'budget-unknown')
  mongo.collection = collection
  assert.equal(sent.length, 2)
  assert.equal(await state.takeTurn(ownerOf(owner.membership)), 'ok')
})
