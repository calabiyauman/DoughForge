import assert from 'node:assert/strict'
import test from 'node:test'
import OpenAI from 'openai'
import { createAssistantSession, RejectedAction } from '@/components/workspace/assistant/session'
import { assistantAccess } from '@/lib/assistant/access'
import { TEMPORARY_PROBLEM } from '@/lib/assistant/failure'
import { handleAssistant, type AssistantDependencies } from '@/lib/assistant/handler'
import { MemoryAssistantState } from '@/lib/assistant/memoryState'
import { userText } from '@/lib/assistant/protocol'
import type { Model } from '@/lib/assistant/responses'
import { assistantScope } from '@/lib/assistant/scope'
import { pickSuggestions, SUGGESTIONS, suggestionsFor } from '@/lib/assistant/suggestions'
import type { Creative } from '@/lib/assistant/creative'
import { assistantTools } from '@/lib/assistant/tools'
import { isArea } from '@/lib/workspace/areas'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { workspaceNavigation } from '@/lib/workspace/navigation'
import { MEMBERSHIP_ROLES } from '@/lib/workspace/types'
import { bakeryFor, setRole } from '../helpers/assistantFixture'

const env = { OPENAI_API_KEY: 'sk-private-value', CHATKIT_DOMAIN_KEY: 'public-domain-key' }
const origin = 'https://bakery.test'

test('the button and page share one access check: scope from the server, nothing for people without an eligible membership', async () => {
  const store = new MemoryWorkspaceStore()
  const { actor, membership, bakery } = await bakeryFor(store)
  for (const role of MEMBERSHIP_ROLES) {
    await setRole(store, membership, role)
    const access = await assistantAccess(store, actor, env)
    assert.ok(access.allowed && access.view.state === 'ready')
    assert.equal(access.view.scope, assistantScope(membership))
    assert.equal(access.view.domainKey, env.CHATKIT_DOMAIN_KEY)
    assert.doesNotMatch(JSON.stringify(access), /sk-private|example\.test|PRIVATE/)
    assert.ok(!JSON.stringify(access).includes(bakery.id))
  }
  assert.deepEqual(await assistantAccess(store, { ...actor, userId: 'stranger' }, env), { allowed: false, reason: 'no-membership' })
  membership.role = 'visitor' as never
  assert.deepEqual(await assistantAccess(store, actor, env), { allowed: false, reason: 'no-access' })
  membership.role = 'owner'
  const getBakery = store.getBakery.bind(store)
  store.getBakery = async id => ({ ...(await getBakery(id))!, onboardingComplete: false })
  assert.deepEqual(await assistantAccess(store, actor, env), { allowed: false, reason: 'onboarding' })
  store.getBakery = async () => null
  assert.deepEqual(await assistantAccess(store, actor, env), { allowed: false, reason: 'onboarding' })
})

test('the access check on every page reads only one membership list and one bakery', async () => {
  const store = new MemoryWorkspaceStore()
  const { actor } = await bakeryFor(store)
  const reads: string[] = []
  const watched = new Proxy(store, {
    get(target, name) {
      const value = Reflect.get(target, name)
      return typeof value === 'function' ? (...args: unknown[]) => { reads.push(String(name)); return value.apply(target, args) } : value
    },
  })
  await assistantAccess(watched, actor, env)
  assert.deepEqual(reads, ['findMembershipsByUser', 'getBakery'])
})

test('not set up and temporarily off are told apart, and only owners hear about the connection', async () => {
  const store = new MemoryWorkspaceStore()
  const { actor, membership } = await bakeryFor(store)
  const view = async (values: Record<string, string>) => {
    const access = await assistantAccess(store, actor, values)
    assert.ok(access.allowed)
    return access.view
  }
  const incomplete: Record<string, string>[] = [
    {}, { OPENAI_API_KEY: env.OPENAI_API_KEY }, { CHATKIT_DOMAIN_KEY: env.CHATKIT_DOMAIN_KEY },
    { ...env, CHATKIT_DOMAIN_KEY: 'sk-secret-by-mistake' }, { ...env, CHATKIT_DOMAIN_KEY: 'local-dev', NODE_ENV: 'production' },
  ]
  for (const values of incomplete) assert.deepEqual(await view(values), { state: 'not-set-up', owner: true })
  for (const role of ['manager', 'employee'] as const) {
    await setRole(store, membership, role)
    assert.deepEqual(await view({}), { state: 'not-set-up', owner: false })
  }
  for (const flag of ['assistant', 'all']) {
    assert.deepEqual(await view({ ...env, DOUGHFORGE_KILL_SWITCH: flag }), { state: 'paused' })
    assert.deepEqual(await view({ DOUGHFORGE_KILL_SWITCH: flag }), { state: 'paused' })
  }
  assert.equal((await view({ ...env, DOUGHFORGE_KILL_SWITCH: 'email' })).state, 'ready')
})

test('starter questions use real tools the role has, pass the message checks and fit the page', async () => {
  const store = new MemoryWorkspaceStore()
  const { ctx, membership } = await bakeryFor(store)
  const everyTool = new Set<string>()
  for (const role of MEMBERSHIP_ROLES) {
    await setRole(store, membership, role)
    const names = assistantTools({ ...ctx, membership, creative: {} as Creative }).map(({ name }) => name)
    names.forEach(name => everyTool.add(name))
    const offered = suggestionsFor(names)
    for (const { label } of offered) {
      assert.ok(SUGGESTIONS.find(item => item.label === label)!.tools.every(tool => names.includes(tool)), `${role}: ${label}`)
    }
    for (const path of [...workspaceNavigation(role).flatMap(({ pages }) => pages.map(({ href }) => href)), '/elsewhere']) {
      const picked = pickSuggestions(offered, path)
      assert.equal(new Set(picked).size, 3, `${role} ${path}`)
      assert.ok(picked.every(({ area }) => isArea(area)))
    }
    const fresh = pickSuggestions(offered, '/workspace', { newBakery: true, most: 4 })
    assert.equal(fresh.length, 4)
    assert.equal(fresh[0].label === 'Add a product', role !== 'employee')
    const labels = pickSuggestions(offered, '/workspace/shop').map(({ label }) => label)
    assert.equal(labels.includes('Confirm an order'), role !== 'employee')
    assert.equal(labels.includes('Mark an order ready'), role === 'employee')
  }
  for (const { prompt, tools } of SUGGESTIONS) {
    assert.ok(tools.every(tool => everyTool.has(tool)), prompt)
    assert.equal(userText({ content: [{ type: 'input_text', text: prompt }], attachments: [] }), prompt)
  }
})

async function chat(model: Model, role: 'owner' | 'employee' = 'owner', enabled = true) {
  const store = new MemoryWorkspaceStore()
  const { actor, membership } = await bakeryFor(store)
  await setRole(store, membership, role)
  const deps: AssistantDependencies = {
    actor: async () => actor, workspace: async () => store, state: async () => new MemoryAssistantState(store),
    orderEmails: async () => { throw new Error('not used') }, enabled: () => enabled, model: () => model,
  }
  const body = { type: 'threads.create', params: { input: { content: [{ type: 'input_text', text: 'Hello' }], attachments: [] } } }
  return handleAssistant(new Request(`${origin}/api/workspace/assistant`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-assistant-scope': assistantScope(membership) }, body: JSON.stringify(body),
  }), 'chat', deps)
}

// The real OpenAI client, answered by a stand-in for the network.
function provider(status: number, code: string): Model {
  const client = new OpenAI({
    apiKey: 'sk-private-value', maxRetries: 0, logLevel: 'off',
    fetch: async () => Response.json({ error: { message: 'Incorrect API key provided: sk-priv***alue', code, type: 'x' } }, { status }),
  })
  return (body, signal) => client.responses.create(body, { signal })
}

async function failureText(response: Response): Promise<string> {
  const events = (await response.text()).trim().split('\n\n').map(line => JSON.parse(line.slice(6)))
  const last = events[events.length - 1]
  assert.equal(last.type, 'error')
  return last.message
}

test('a rejected key ends the reply with a clear message by role, and never repeats what OpenAI sent', async t => {
  const logged = t.mock.method(console, 'error', () => {})
  for (const [status, code] of [[401, 'invalid_api_key'], [403, 'x'], [404, 'model_not_found'], [429, 'insufficient_quota']] as const) {
    assert.match(await failureText(await chat(provider(status, code))), /AI connection needs attention.*Nothing in your bakery was changed/)
    const simple = await failureText(await chat(provider(status, code), 'employee'))
    assert.match(simple, /can’t answer right now.*owner know/)
    assert.doesNotMatch(simple, /connection|key|OpenAI/i)
  }
  assert.equal(logged.mock.callCount(), 8)
  assert.match(String(logged.mock.calls[0].arguments[0]), /HTTP 401/)
  assert.doesNotMatch(JSON.stringify(logged.mock.calls.map(call => call.arguments)), /sk-|Incorrect/)
})

test('outages and rate limits are called temporary, and the kill switch says the assistant is off', async () => {
  for (const model of [provider(500, 'x'), provider(429, 'rate_limit_exceeded'), async () => { throw new Error('private detail') }]) {
    assert.equal(await failureText(await chat(model)), TEMPORARY_PROBLEM)
  }
  const off = await chat(provider(500, 'x'), 'owner', false)
  assert.equal(off.status, 503)
  assert.match((await off.json()).error, /turned off for now/)
})

test('the browser session passes on the reason a message was refused, and clears it once one is accepted', async t => {
  // Browsers resolve relative addresses against the page; Node does not.
  const NodeRequest = globalThis.Request
  class PageRequest extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) { super(typeof input === 'string' ? new URL(input, origin) : input, init) }
  }
  Object.assign(globalThis, { window: { location: { origin } }, Request: PageRequest })
  t.after(() => {
    delete (globalThis as { window?: unknown }).window
    globalThis.Request = NodeRequest
  })
  let answer = () => Response.json({ error: 'Turned off.' }, { status: 503 })
  t.mock.method(globalThis, 'fetch', async () => answer())
  const notices: string[] = []
  let denied = 0
  const session = createAssistantSession('scope', () => { denied++ }, message => notices.push(message))
  const send = (type: string) => session.api.fetch(session.api.url, { method: 'POST', body: JSON.stringify({ type }) })
  await send('threads.create')
  await assert.rejects(session.actions({ type: 'check' }), (error: Error) => error instanceof RejectedAction && error.message === 'Turned off.')
  // A confirmation that fails this way may have been saved, so it is never reported as refused.
  await assert.rejects(session.actions({ type: 'confirm', threadId: 't', id: 'i' }), (error: Error) => !(error instanceof RejectedAction))
  answer = () => Response.json({ data: [] })
  await send('items.list')
  assert.deepEqual(notices, ['Turned off.'])
  await send('threads.add_user_message')
  assert.deepEqual(notices, ['Turned off.', ''])
  answer = () => Response.json({}, { status: 403 })
  await assert.rejects(send('threads.create'))
  assert.equal(denied, 1)
})
