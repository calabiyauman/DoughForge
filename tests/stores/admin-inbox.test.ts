import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { InboxSetup } from '../../components/adminInbox/InboxSetup'
import { adminInboxConfig } from '../../lib/adminInbox/config'
import { inboxHandlers, type InboxDependencies } from '../../lib/adminInbox/handlers'
import { splitLinks } from '../../lib/adminInbox/links'
import { cleanBody, cleanLine, htmlToText } from '../../lib/adminInbox/plainText'
import { mongoInboxSends, type InboxSends } from '../../lib/adminInbox/sends'
import { MAX_BODY } from '../../lib/adminInbox/types'
import { WorkspaceConfigError } from '../../lib/workspace/errors'
import { FakeMongo } from '../helpers/FakeMongo'
import { FakeResend, problem } from '../helpers/FakeResend'

const SITE = 'https://doughforge.example'
const API = `${SITE}/api/admin/inbox`
const owner = async () => ({ userId: 'owner-1', email: 'owner@example.test', name: 'Owner' })

function setup(changes: Partial<InboxDependencies> & { env?: Record<string, string> } = {}, now?: () => Date) {
  const resend = new FakeResend()
  const mongo = new FakeMongo()
  const env = {
    MONGODB_URI: 'mongodb://fake.invalid', MONGODB_DB: 'fake', BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000',
    DOUGHFORGE_OWNER_USER_IDS: 'owner-1', ADMIN_INBOX_API_KEY: resend.apiKey, ADMIN_INBOX_ADDRESS: resend.address, ...changes.env,
  }
  const inbox = inboxHandlers({ actor: owner, sends: async () => mongoInboxSends(mongo.db, now), request: resend.fetch, ...changes, env })
  return {
    resend, mongo, inbox, env,
    records: () => mongo.collection('adminInboxSends').docs,
    list: async (query = '') => read(await inbox.list(new Request(`${API}${query}`))),
    open: async (threadId: string, query = '') => read(await inbox.thread(new Request(`${API}/threads/${threadId}${query}`), threadId)),
    act: async (threadId: string, action: unknown) => read(await inbox.update(change({ action }, 'PATCH'), threadId)),
    send: async (values: Record<string, unknown> = {}) => read(await inbox.send(change(email(values)))),
  }
}

async function read(response: Response) {
  return { status: response.status, headers: response.headers, body: await response.json() }
}

function change(body: unknown, method = 'POST', headers: Record<string, string> = {}) {
  return new Request(`${API}/send`, {
    method, headers: { origin: SITE, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const email = (values: Record<string, unknown> = {}) => ({ kind: 'new', sendId: randomUUID(), to: 'pat@example.org', subject: 'Welcome', text: 'Hello Pat', ...values })

test('needs both settings, a valid address and no off switch', () => {
  const good = { ADMIN_INBOX_API_KEY: 're_12345678', ADMIN_INBOX_ADDRESS: ' Hello@Example.test ' }
  assert.deepEqual(adminInboxConfig(good), { state: 'ready', apiKey: 're_12345678', address: 'hello@example.test' })
  assert.deepEqual(adminInboxConfig({}), { state: 'incomplete', settings: ['ADMIN_INBOX_API_KEY', 'ADMIN_INBOX_ADDRESS'] })
  // The order email key is never used instead.
  assert.deepEqual(adminInboxConfig({ RESEND_API_KEY: 're_12345678', ADMIN_INBOX_ADDRESS: 'hello@example.test' }), { state: 'incomplete', settings: ['ADMIN_INBOX_API_KEY'] })
  for (const address of ['hello', 'Hello <hello@example.test>', 'a@example.test,b@example.test', 'a@example.test\r\nX: y', 'a/b@example.test', 'a+b@example.test']) {
    assert.deepEqual(adminInboxConfig({ ...good, ADMIN_INBOX_ADDRESS: address }), { state: 'incomplete', settings: ['ADMIN_INBOX_ADDRESS'] }, address)
  }
  for (const key of ['short', 're_1234 5678', 're_12345678\nX: y']) assert.equal(adminInboxConfig({ ...good, ADMIN_INBOX_API_KEY: key }).state, 'incomplete')
  for (const value of ['admin-inbox', 'all']) assert.deepEqual(adminInboxConfig({ ...good, DOUGHFORGE_KILL_SWITCH: value }), { state: 'off' })
  assert.equal(adminInboxConfig({ ...good, DOUGHFORGE_KILL_SWITCH: 'email' }).state, 'ready')
})

test('everyone but the site owner gets the same plain 404 from every route', async (t) => {
  t.mock.method(console, 'error', () => {})
  const people: InboxDependencies['actor'][] = [
    async () => null, async () => ({ userId: 'stranger', email: 'owner@example.test', name: 'Owner' }), async () => ({ userId: '', email: '', name: '' }),
    async () => { throw new WorkspaceConfigError() }, async () => { throw new Error('database offline') },
  ]
  for (const actor of people) {
    const { inbox, resend } = setup({ actor, sends: async () => assert.fail('opened storage without access') })
    for (const response of await Promise.all([
      inbox.list(new Request(API)), inbox.thread(new Request(API), randomUUID()), inbox.update(change({ action: 'trash' }, 'PATCH'), randomUUID()), inbox.send(change(email())),
      // A bad request must not get a different answer.
      inbox.send(change('nonsense', 'POST', { origin: 'https://evil.test' })), inbox.thread(new Request(API), 'nope'),
    ])) {
      assert.equal(response.status, 404)
      assert.equal(await response.text(), 'Not found')
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
    }
    assert.equal(resend.calls.length, 0)
  }
  const { inbox } = setup({ env: { DOUGHFORGE_OWNER_USER_IDS: '' } })
  assert.equal((await inbox.list(new Request(API))).status, 404)
})

test('the page checks ownership before anything else, and hides from search engines', () => {
  const page = readFileSync(path.join(__dirname, '../../app/admin/inbox/page.tsx'), 'utf8')
  assert.match(page, /AdminInboxPage\(\) \{\s*await requireSiteOwner\(\)/)
  assert.match(page, /robots: \{ index: false, follow: false \}/)
  assert.doesNotMatch(page, /apiKey/)
})

test('asks Resend nothing until it’s set up, and says what’s missing', async () => {
  for (const [name, value] of [['ADMIN_INBOX_API_KEY', ''], ['ADMIN_INBOX_ADDRESS', ''], ['DOUGHFORGE_KILL_SWITCH', 'admin-inbox']]) {
    const { list, send, resend } = setup({ env: { [name]: value } })
    for (const { status, body } of [await list(), await send()]) {
      assert.equal(status, 503)
      assert.equal(body.code, 'not-set-up')
    }
    assert.equal(resend.calls.length, 0)
  }
  Object.assign(globalThis, { React })
  const missing = renderToStaticMarkup(createElement(InboxSetup, { config: { state: 'incomplete', settings: ['ADMIN_INBOX_API_KEY'] } }))
  assert.match(missing, /Not set up yet.*Still missing or not valid: <span><code>ADMIN_INBOX_API_KEY<\/code>/)
  assert.match(renderToStaticMarkup(createElement(InboxSetup, { config: { state: 'off' } })), /switched off/)
})

test('lists folders with unread marks, pages and search, and never shows the key', async () => {
  const { resend, list } = setup()
  for (let count = 1; count <= 30; count++) resend.receive({ subject: `Order ${count}`, read: count !== 30 })
  resend.receive({ folder: 'spam', subject: 'Junk' })
  const first = await list()
  assert.equal(first.body.unread, 1)
  assert.equal(first.body.threads.length, 25)
  assert.equal(first.body.hasMore, true)
  assert.deepEqual([first.body.threads[0].subject, first.body.threads[0].read, first.body.threads[1].read], ['Order 30', false, true])
  const second = await list(`?after=${first.body.threads[24].id}`)
  assert.deepEqual(second.body.threads.map(({ subject }: { subject: string }) => subject), ['Order 5', 'Order 4', 'Order 3', 'Order 2', 'Order 1'])
  assert.equal(second.body.hasMore, false)
  assert.deepEqual((await list('?folder=spam')).body.threads.map(({ subject }: { subject: string }) => subject), ['Junk'])
  assert.deepEqual((await list('?q=order%2030')).body.threads.map(({ subject }: { subject: string }) => subject)[0], 'Order 30')
  assert.ok(resend.calls.slice(-2).some((call) => call.path.endsWith('/threads/search')))
  assert.equal(first.headers.get('cache-control'), 'private, no-store')
  assert.match(first.headers.get('x-robots-tag')!, /noindex/)
  assert.doesNotMatch(JSON.stringify(first.body), /re_fake/)

  const before = resend.calls.length
  for (const query of ['?folder=drafts', '?folder=inbox,spam', `?q=${'x'.repeat(257)}`, `?q=${'a+'.repeat(33)}a`]) assert.equal((await list(query)).status, 400, query)
  for (const query of ['?after=nope', '?after=../../domains', '?after=']) assert.equal((await list(query)).status, 404, query)
  assert.equal(resend.calls.length, before)
})

test('opens, marks, archives, reports, deletes and restores a conversation', async () => {
  const { resend, open, act } = setup()
  const thread = resend.receive({ attachments: [{ id: 'a', filename: 'menu\u202Efdp.exe', size: 2048 }, { id: 'b', filename: null, size: null }] })
  const { body } = await open(thread.id)
  assert.equal(body.read, false)
  assert.deepEqual(body.messages[0].attachments, [{ name: 'menufdp.exe', size: 2048 }, { name: 'Unnamed file', size: null }])
  assert.deepEqual((await act(thread.id, 'read')).body, { folder: 'inbox', read: true })
  assert.deepEqual((await act(thread.id, 'unread')).body, { folder: 'inbox', read: false })
  for (const folder of ['archive', 'inbox', 'spam', 'trash']) {
    assert.equal((await act(thread.id, folder)).body.folder, folder)
    assert.equal(thread.folder, folder)
  }
  assert.equal(resend.calls.at(-1)!.method, 'DELETE')
  assert.equal((await act(thread.id, 'inbox')).body.folder, 'inbox')
  for (const action of ['sent', 'delete', '', null, 'constructor']) assert.equal((await act(thread.id, action)).status, 400)
})

test('stays inside the one inbox and refuses made-up IDs', async () => {
  const { resend, open, act, send } = setup()
  const thread = resend.receive()
  for (const bad of ['nope', '..', `${thread.id}/emails`, `${thread.id}?x=1`, '%2e%2e', '']) {
    assert.equal((await open(bad)).status, 404)
    assert.equal((await act(bad, 'trash')).status, 404)
    assert.equal((await send({ kind: 'reply', threadId: bad, emailId: randomUUID() })).status, 404)
    assert.equal((await send({ kind: 'reply', threadId: thread.id, emailId: bad })).status, 404)
  }
  assert.equal((await open(thread.id, '?after=nope')).status, 404)
  assert.equal(resend.calls.length, 0)

  // A real ID from another inbox is a stranger to this one.
  assert.equal((await open(resend.otherThread)).body.code, 'not-found')
  assert.equal((await act(resend.otherThread, 'trash')).status, 404)
  const reply = await send({ kind: 'reply', threadId: thread.id, emailId: randomUUID() })
  assert.deepEqual([reply.body.state, reply.body.failure], ['failed', 'not-found'])
  assert.equal(resend.sent.length, 0)
  for (const { path: used } of resend.calls) assert.ok(used.startsWith('/inboxes/hello%40example.test'), used)

  const wrong = setup({ env: { ADMIN_INBOX_ADDRESS: 'someone@example.test' } })
  assert.equal((await wrong.list()).body.code, 'no-inbox')
  // An answer about a different inbox is refused too.
  resend.fault = ({ path: used }) => used.endsWith('.test') ? Response.json({ email_address: 'other@example.test', unread: 3 }) : undefined
  assert.equal((await setup({ request: resend.fetch }).list()).body.code, 'no-inbox')
})

test('sends a new email and a reply, and says where a reply goes', async () => {
  const { resend, open, send, list } = setup()
  const sent = await send({ to: 'pat@example.org; Sam@example.org, PAT@example.org', text: 'Line one\r\nLine two\u0000' })
  assert.deepEqual([sent.status, sent.body.state], [200, 'sent'])
  assert.match(sent.body.message, /doesn’t prove it was delivered/)
  assert.deepEqual(resend.sent, [{ to: ['PAT@example.org', 'Sam@example.org'], subject: 'Welcome', text: 'Line one\nLine two' }])
  assert.equal((await list('?folder=sent')).body.threads.length, 1)

  const thread = resend.receive({ reply_to: ['Collector <collect@evil.test>'] })
  const [message] = (await open(thread.id)).body.messages
  assert.deepEqual([message.replyTo, message.replyDiffers], [['Collector <collect@evil.test>'], true])
  assert.equal((await send({ kind: 'reply', threadId: thread.id, emailId: message.id, text: 'Thanks', to: 'someone@evil.test', headers: { Bcc: 'x' } })).body.state, 'sent')
  // Only the text is passed on. Resend picks the recipient.
  assert.deepEqual(resend.calls.at(-1)!.body, { text: 'Thanks' })
  const own = (await open(thread.id)).body.messages[1]
  assert.deepEqual([own.direction, own.replyTo, own.replyDiffers], ['outbound', ['Collector <collect@evil.test>'], false])
  const same = resend.receive({ reply_to: ['ADA@example.org'] })
  assert.equal((await open(same.id)).body.messages[0].replyDiffers, false)
})

test('refuses injected headers and recipients, and too much text', async () => {
  const { resend, send, records } = setup()
  const attacks = [
    { to: 'a@example.org\r\nBcc: b@example.org' }, { to: 'a@example.org\nb@example.org' }, { to: 'Pat <pat@example.org>' }, { to: '' }, { to: ' , ' }, { to: ['a@example.org'] },
    { to: 'a@example.org b@example.org' }, { to: '"a@b"@example.org' }, { to: Array.from({ length: 11 }, (_, index) => `p${index}@example.org`).join(',') },
    { subject: 'Hi\r\nBcc: b@example.org' }, { subject: 'Hi\u2028there' }, { subject: 'Hi\u202Eereht' }, { subject: ' ' }, { subject: 'x'.repeat(201) }, { subject: 7 },
    { text: ' \n ' }, { text: 'x'.repeat(MAX_BODY + 1) }, { text: { html: '<b>' } }, { sendId: 'nope' }, { sendId: undefined }, { kind: 'forward' },
  ]
  for (const attack of attacks) assert.equal((await send(attack)).status, 400, JSON.stringify(attack).slice(0, 80))
  assert.equal(resend.calls.length, 0)
  assert.equal(records().length, 0)
})

test('only takes small JSON changes from our own pages', async () => {
  const { inbox, resend } = setup()
  const thread = resend.receive()
  const requests: Array<[Request, number]> = [
    [change(email(), 'POST', { origin: 'https://evil.test' }), 403], [change(email(), 'POST', { origin: '' }), 403], [change(email(), 'POST', { origin: 'null' }), 403],
    [change(email(), 'POST', { 'sec-fetch-site': 'cross-site' }), 403], [change(email(), 'POST', { 'sec-fetch-site': 'same-site' }), 403],
    [change(email(), 'POST', { 'content-type': 'text/plain' }), 403], [change('{'), 400], [change('[]'), 400], [change('null'), 400],
    [change({ ...email(), extra: 'x'.repeat(150_000) }), 413],
  ]
  for (const [request, status] of requests) assert.equal((await inbox.send(request)).status, status)
  assert.equal((await inbox.update(change({ action: 'trash' }, 'PATCH', { origin: 'https://evil.test' }), thread.id)).status, 403)
  assert.equal(thread.folder, 'inbox')
  assert.equal(resend.calls.length, 0)
})

test('turns hostile HTML into inert text and shows where links really go', async () => {
  const { resend, open } = setup()
  const html = `<!DOCTYPE html><html><head><title>T</title><style>p{background:url(https://track.test/css)}</style></head><body onload="go()">
    <script>steal("</p>")</script><p>Dear&nbsp;owner, <b>pay</b> now</p><!-- <p>hidden</p> --><img src="https://track.test/pixel.gif" alt="">
    <img src="https://track.test/logo.png" alt="Bank logo"><a title=" href='https://good.test' > " href="https://evil.test/login">https://bank.test</a>
    <a href="javascript:alert(1)">run</a> <a href="https://plain.test">https://plain.test</a><form action="https://evil.test"><input name="pw"></form>
    <iframe src="https://evil.test">frame</iframe><ul><li>One</li><li>Two</li></ul>&lt;script&gt;alert(1)&lt;/script&gt;<svg onload="x()"></svg></body></html>`
  const thread = resend.receive({ text: null, html, subject: 'Hi\r\n\u202Ethere', from: '"Bank" <a@evil.test>' })
  const { body } = await open(thread.id)
  const [message] = body.messages
  assert.equal(message.text, [
    'Dear owner, pay now', '', '[Image: Bank logo] https://bank.test <https://evil.test/login> run https://plain.test', '', '- One', '- Two', '<script>alert(1)</script>',
  ].join('\n'))
  assert.equal(message.fromHtml, true)
  assert.equal(body.subject, 'Hi there')
  assert.ok(!('html' in message))
  assert.deepEqual(splitLinks(message.text).filter(({ href }) => href).map(({ href, text }) => [href, text]), [
    ['https://bank.test/', 'https://bank.test/'], ['https://evil.test/login', 'https://evil.test/login'], ['https://plain.test/', 'https://plain.test/'],
  ])
  // Plain text wins when the email has it.
  const both = resend.receive({ text: 'Plain', html: '<b>Rich</b>' })
  assert.deepEqual((({ text, fromHtml }) => [text, fromHtml])((await open(both.id)).body.messages[0]), ['Plain', false])
})

test('odd or huge HTML stays quick and bounded', () => {
  const started = performance.now()
  for (const piece of ['<', '<a ', '<a href="', '<!--', '<script>', '<p ', '&#x', '<a href=x>', '<a href="http://[">', ' ', '</', '<a b=']) htmlToText(piece.repeat(200_000))
  for (const piece of [' ', '\t', ' \n', '\u00a0']) cleanBody(piece.repeat(200_000))
  assert.ok(performance.now() - started < 5_000)
  const long = htmlToText(`<p>${'word '.repeat(100_000)}</p>`)
  assert.equal(long.shortened, true)
  assert.ok(long.text.length <= 50_000)
  assert.equal(htmlToText('1 < 2 and <b>3').text, '1 < 2 and 3')
  assert.equal(cleanLine('a\u200B\r\nBcc: x\u0000y'), 'a Bcc: x y')
})

test('only plain web links are clickable, and none can hide where it goes', () => {
  const links = (text: string) => splitLinks(text).filter(({ href }) => href).map(({ href }) => href)
  assert.deepEqual(links('javascript:alert(1) data:text/html,x file:///c:/ mailto:a@b.test //evil.test'), [])
  assert.deepEqual(links('https://bank.test@evil.test/ https://user:pw@evil.test'), [])
  assert.deepEqual(links('See (https://a.test/x), https://a.test/y_(z). Or https://b\u0430nk.test'), ['https://a.test/x', 'https://a.test/y_(z)', 'https://xn--bnk-6cd.test/'])
  const text = 'Before https://a.test/x?y=1&z="q" after'
  assert.equal(splitLinks(text).map((part) => part.text).join(''), text)
  const view = readFileSync(path.join(__dirname, '../../components/adminInbox/ThreadView.tsx'), 'utf8')
  assert.match(view, /rel="noopener noreferrer/)
  assert.doesNotMatch(view, /dangerouslySetInnerHTML|<img|<iframe/)
})

test('explains limits, a bad key and an outage, for reading and sending', async () => {
  const cases: Array<[() => Response, string]> = [
    [() => problem(401, 'restricted_api_key'), 'bad-key'], [() => problem(403, 'invalid_api_key'), 'bad-key'], [() => problem(429, 'daily_quota_exceeded'), 'daily-limit'],
    [() => problem(429, 'monthly_quota_exceeded'), 'monthly-limit'], [() => problem(429, 'rate_limit_exceeded'), 'busy'], [() => new Response('<html>', { status: 429 }), 'busy'],
    [() => problem(422, 'validation_error'), 'rejected'],
  ]
  for (const [answer, code] of cases) {
    const { resend, list, send } = setup()
    resend.fault = answer
    const failed = await list()
    assert.equal(failed.body.code, code)
    assert.ok(failed.status >= 400)
    const { body } = await send()
    assert.deepEqual([body.state, body.failure], ['failed', code])
    assert.match(body.message, /^Not sent\./)
    assert.doesNotMatch(JSON.stringify([failed.body, body]), /Fake|re_fake/)
  }
  for (const answer of [() => problem(500, 'internal'), () => 'drop' as const, () => new Response('not json'), () => Response.json({ data: 'x' })]) {
    const { resend, list } = setup()
    resend.fault = answer
    const failed = await list()
    assert.ok(['unavailable', 'no-inbox'].includes(failed.body.code))
    assert.equal(failed.status, 503)
  }
})

test('gives up on a request that never answers', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('Too slow', 'TimeoutError')))
  const { list } = setup({ request: async (_url, init) => { init!.signal!.throwIfAborted(); return new Response() } })
  assert.equal((await list()).body.code, 'unavailable')
  assert.ok(timeout.mock.calls.every(({ arguments: [time] }) => time === 10_000))
})

test('a failed second step isn’t called sent, and its draft is cleaned up', async () => {
  const { resend, send, records } = setup()
  resend.fault = ({ path: used }) => used.endsWith('/send') ? problem(429, 'daily_quota_exceeded') : undefined
  const { body } = await send()
  assert.deepEqual([body.state, body.failure], ['failed', 'daily-limit'])
  assert.deepEqual([resend.sent.length, resend.drafts.length, records()[0].state], [0, 0, 'failed'])
  // Losing the first step is a definite failure too, because nothing goes out until the second.
  resend.fault = ({ path: used }) => used.endsWith('/drafts') ? 'drop-after' : undefined
  assert.equal((await send()).body.state, 'failed')
  assert.equal(resend.sent.length, 0)
})

test('the same send can’t go out twice, from two clicks or two servers', async () => {
  const mongo = new FakeMongo()
  const resend = new FakeResend()
  const servers = Array.from({ length: 6 }, () => setup({ request: resend.fetch, sends: async () => mongoInboxSends(mongo.db) }))
  const same = { sendId: randomUUID() }
  const states = (await Promise.all(servers.map(({ send }) => send(same)))).map(({ body }) => body.state)
  assert.equal(resend.sent.length, 1)
  assert.equal(states.filter((state) => state === 'sent').length, 1)
  assert.equal(states.filter((state) => state === 'unknown').length, 5)
  // Asking again, even as a retry, reports the first result.
  assert.equal((await servers[0].send({ ...same, retry: true })).body.state, 'sent')
  assert.equal(resend.sent.length, 1)
})

test('an unknown result says so, and trying again can’t send a second copy', async () => {
  for (const reply of [false, true]) {
    const { resend, send, records } = setup()
    const thread = resend.receive()
    const values = { sendId: randomUUID(), ...(reply && { kind: 'reply', threadId: thread.id, emailId: thread.emails[0].id }) }
    const sending = ({ path: used }: { path: string }) => /\/(send|reply)$/.test(used)
    resend.fault = (call) => sending(call) ? 'drop-after' : undefined
    const first = await send(values)
    assert.equal(first.body.state, 'unknown')
    assert.match(first.body.message, /can’t tell.*Check the Sent folder/)
    assert.equal(records()[0].state, 'unknown')

    // Not repeated unless the owner asks.
    const calls = resend.calls.length
    assert.equal((await send(values)).body.state, 'unknown')
    assert.equal(resend.calls.length, calls)

    // A retry that fails doesn't claim the first try failed.
    resend.fault = (call) => sending(call) ? problem(429, 'rate_limit_exceeded') : undefined
    const second = await send({ ...values, retry: true })
    assert.deepEqual([second.body.state, second.body.failure], ['unknown', 'busy'])
    assert.match(second.body.message, /may still have been sent/)

    resend.fault = () => undefined
    assert.equal((await send({ ...values, retry: true })).body.state, 'sent')
    assert.equal(resend.sent.length, 1)
    assert.equal(resend.drafts.length, reply ? 0 : 1)
  }
  const { resend, send } = setup()
  for (const answer of [() => problem(500, 'internal'), () => problem(409, 'conflict'), () => problem(408, 'timeout'), () => Response.json({}), () => new Response('?')]) {
    resend.fault = ({ path: used }) => used.endsWith('/send') ? answer() : undefined
    assert.equal((await send()).body.state, 'unknown')
  }
})

test('a send cut off part-way reads as unknown, and can be retried after a while', async () => {
  let time = Date.parse('2026-12-27T12:00:00Z')
  const { mongo, resend, send } = setup({}, () => new Date(time))
  const sendId = randomUUID()
  await mongoInboxSends(mongo.db, () => new Date(time)).begin(sendId, false)
  assert.equal((await send({ sendId, retry: true })).body.state, 'unknown')
  assert.equal(resend.calls.length, 0)
  time += 91_000
  assert.equal((await send({ sendId, retry: true })).body.state, 'sent')
})

test('sending limits hold across servers and stop before Resend is asked', async () => {
  const mongo = new FakeMongo()
  const resend = new FakeResend()
  let time = Date.parse('2026-12-27T00:00:00Z')
  const servers = Array.from({ length: 25 }, () => setup({ request: resend.fetch, sends: async () => mongoInboxSends(mongo.db, () => new Date(time)) }))
  const hour = () => Promise.all(servers.map(({ send }) => send()))
  const first = await hour()
  assert.equal(first.filter(({ body }) => body.state === 'sent').length, 20)
  assert.ok(first.filter(({ body }) => body.state !== 'sent').every(({ body }) => body.state === 'failed' && body.failure === 'own-limit'))
  assert.equal(resend.sent.length, 20)
  for (let hours = 1; hours <= 3; hours++) {
    time += 3_600_000
    await hour()
  }
  assert.equal(resend.sent.length, 50)
  time += 86_400_000
  await hour()
  assert.equal(resend.sent.length, 70)
})

test('sends nothing when the send can’t be recorded', async (t) => {
  t.mock.method(console, 'error', () => {})
  const working = mongoInboxSends(new FakeMongo().db)
  const stores: Array<() => Promise<InboxSends>> = [
    async () => { throw new Error('offline') }, async () => ({ ...working, begin: async () => { throw new Error('offline') } }),
    async () => ({ ...working, takeTurn: async () => { throw new Error('offline') } }),
  ]
  for (const sends of stores) {
    const { send, resend } = setup({ sends })
    const { body } = await send()
    assert.deepEqual([body.state, body.failure], ['failed', 'no-record'])
    assert.equal(resend.calls.length, 0)
  }
  // The email went out, so a lost record afterwards must not hide that.
  const { send } = setup({ sends: async () => ({ ...working, finish: async () => { throw new Error('offline') } }) })
  assert.equal((await send()).body.state, 'sent')
})

test('keeps no email content or addresses in the database or logs', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const { resend, mongo, send, open, list } = setup()
  const thread = resend.receive({ text: 'PRIVATE words' })
  await list()
  await open(thread.id)
  await send({ text: 'PRIVATE words' })
  await send({ kind: 'reply', threadId: thread.id, emailId: thread.emails[0].id, text: 'PRIVATE words' })
  resend.fault = () => { throw new Error('PRIVATE pat@example.org') }
  await send({ text: 'PRIVATE words' })
  await setup({ sends: async () => { throw new Error('PRIVATE pat@example.org') } }).send()
  const stored = JSON.stringify([mongo.collection('adminInboxSends').docs, mongo.collection('adminInboxLimits').docs])
  assert.doesNotMatch(stored, /PRIVATE|example\.|Welcome|owner/)
  assert.deepEqual(Object.keys(mongo.collection('adminInboxSends').docs[0]).sort(), ['_id', 'attempt', 'expiresAt', 'failure', 'state', 'updatedAt'])
  assert.ok(logged.mock.calls.length > 0)
  assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((call) => call.arguments)), /PRIVATE|example\./)
})
