import assert from 'node:assert/strict'
import test from 'node:test'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { EarlyAccessNotice } from '../../components/early-access/EarlyAccessNotice'
import { EARLY_ACCESS_CONTACT, isContactReady } from '../../lib/earlyAccess/contact'
import { earlyAccessCsv } from '../../lib/earlyAccess/csv'
import { isSiteOwner, openEarlyAccess } from '../../lib/earlyAccess/gate'
import { manageEarlyAccess, requestEarlyAccess } from '../../lib/earlyAccess/handlers'
import { createEarlyAccessStore } from '../../lib/earlyAccess/store'
import { TRAP_FIELD, type EarlyAccessStore } from '../../lib/earlyAccess/types'
import { parseEarlyAccess } from '../../lib/earlyAccess/validation'
import { isLegalReady } from '../../lib/legal'
import { MemoryWorkspaceStore } from '../../lib/workspace/memoryStore'
import { recordEarlyAccessAnalyticsEvent, recordPublicAnalyticsEvent } from '../../lib/workspace/service'
import { TENANT_COLLECTIONS } from '../../lib/workspace/tenantCollections'
import { FakeMongo } from '../helpers/FakeMongo'

const contact = { operatorName: 'Pat Example', contactEmail: 'early@example.com' }
const env = {
  EARLY_ACCESS_ENABLED: 'true', MONGODB_URI: 'mongodb://fake.invalid', MONGODB_DB: 'fake', BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000',
}
const answers = {
  name: 'Alex Sample', email: 'alex@example.com', bakeryName: 'Sample Street Bakery', locations: 2, pointOfSale: 'Toast', help: '', marketingOptIn: false,
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://doughforge.example/api/early-access', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers }, body: JSON.stringify(body),
  })
}

function setup(options: { store?: () => Promise<EarlyAccessStore>; env?: Record<string, string>; contact?: typeof contact } = {}) {
  const mongo = new FakeMongo()
  const store = createEarlyAccessStore(mongo.db)
  let counted = 0
  const send = requestEarlyAccess({
    env: options.env ?? env, contact: options.contact ?? contact, store: options.store ?? (async () => store), count: async () => { counted++ },
  })
  return { mongo, store, send, saved: () => mongo.collection('earlyAccessRequests').docs, counted: () => counted }
}

test('early access opens only with the flag, a name, an email, a database and no kill switch', () => {
  const blank = (name: string) => ({ ...env, [name]: '' })
  const on = { flag: 'true', name: contact.operatorName, email: contact.contactEmail, uri: env.MONGODB_URI, stop: '' }
  // Every combination of one good and one missing value for each part.
  const off = { flag: '', name: ' ', email: '', uri: '', stop: 'early-access' }
  for (let mask = 0; mask < 32; mask++) {
    const pick = (key: keyof typeof on, bit: number) => (mask & (1 << bit) ? off : on)[key]
    const opened = openEarlyAccess(
      { ...env, EARLY_ACCESS_ENABLED: pick('flag', 0), MONGODB_URI: pick('uri', 3), DOUGHFORGE_KILL_SWITCH: pick('stop', 4) },
      { operatorName: pick('name', 1), contactEmail: pick('email', 2) }
    )
    assert.deepEqual(opened, mask === 0 ? contact : null, String(mask))
  }
  for (const flag of ['yes', '1', 'TRUE', 'false']) assert.equal(openEarlyAccess({ ...env, EARLY_ACCESS_ENABLED: flag }, contact), null, flag)
  for (const name of ['MONGODB_DB', 'BETTER_AUTH_SECRET']) assert.equal(openEarlyAccess(blank(name), contact), null, name)
  for (const contactEmail of ['nope', 'a@b', 'Pat <early@example.com>', 'a@example.com, b@example.com', 'a@example.com?bcc=b@example.com']) {
    assert.equal(openEarlyAccess(env, { ...contact, contactEmail }), null, contactEmail)
  }
  assert.equal(openEarlyAccess({ ...env, DOUGHFORGE_KILL_SWITCH: 'all' }, contact), null)
  assert.deepEqual(openEarlyAccess({ ...env, DOUGHFORGE_KILL_SWITCH: 'assistant' }, contact), contact)
})

test('early access doesn’t wait for the legal pages, and uses the real contact by default', () => {
  assert.equal(isLegalReady(), false)
  assert.deepEqual(openEarlyAccess(env, contact), contact)
  assert.equal(openEarlyAccess(env) !== null, isContactReady(EARLY_ACCESS_CONTACT))
})

test('the server refuses requests while the form is closed', async () => {
  for (const options of [{ env: { ...env, EARLY_ACCESS_ENABLED: '' } }, { contact: { ...contact, operatorName: '' } }]) {
    const closed = setup({ ...options, store: async () => assert.fail('the closed form opened storage') })
    const response = await closed.send(post(answers))
    assert.equal(response.status, 503)
    assert.match((await response.json()).error, /Nothing was saved/)
  }
})

test('the notice says who, what, why, how long and how to be removed', () => {
  // The test runner compiles JSX to React.createElement; Next doesn't need this.
  Object.assign(globalThis, { React })
  const html = renderToStaticMarkup(createElement(EarlyAccessNotice, { contact }))
  const text = html.replace(/<[^>]+>/g, '')
  assert.match(text, /Who collects them: Pat Example/)
  assert.match(text, /your name, email, bakery name, number of locations, point of sale and what you’d like help with/)
  assert.match(text, /to contact you about early access/)
  assert.match(text, /only if you tick the box/)
  assert.match(text, /after 12 months/)
  assert.match(html, /To be removed sooner:<\/strong> email <a href="mailto:early@example\.com">early@example\.com<\/a>/)
  assert.match(text, /privacy page is a draft and isn’t in effect/)
})

test('saves only the listed answers, for 12 months, outside bakery data', async () => {
  const { send, saved, mongo } = setup()
  assert.equal((await send(post({ ...answers, email: ' Alex@Example.com ', bakeryId: 'x', role: 'owner' }))).status, 200)
  const [{ createdAt, expiresAt, ...row }] = saved()
  assert.deepEqual(row, {
    _id: 'alex@example.com', name: 'Alex Sample', bakeryName: 'Sample Street Bakery', locations: 2, pointOfSale: 'Toast', help: '', marketingOptIn: false,
  })
  const days = ((expiresAt as Date).getTime() - (createdAt as Date).getTime()) / 86_400_000
  assert.ok(days === 365 || days === 366)
  assert.ok(!(TENANT_COLLECTIONS as readonly string[]).includes('earlyAccessRequests'))
  assert.doesNotMatch(JSON.stringify(mongo.collection('earlyAccessLimits').docs), /203\.0\.113\.7/)
})

test('new and repeat emails get the same reply, and a repeat changes nothing', async () => {
  const { send, saved, counted } = setup()
  const first = await send(post(answers))
  const repeat = await send(post({ ...answers, name: 'Someone Else', marketingOptIn: true }))
  assert.equal(repeat.status, first.status)
  assert.deepEqual([...repeat.headers], [...first.headers])
  assert.equal(await repeat.text(), await first.text())
  assert.equal(saved().length, 1)
  assert.equal(saved()[0].name, 'Alex Sample')
  assert.equal(saved()[0].marketingOptIn, false)
  assert.equal(counted(), 2)
})

test('an expired request can be made again', async () => {
  const { store, saved } = setup()
  await store.save(parseEarlyAccess(answers))
  saved()[0].expiresAt = new Date(0)
  await store.save(parseEarlyAccess({ ...answers, name: 'New Name' }))
  assert.deepEqual(saved().map(({ name }) => name), ['New Name'])
})

test('checks answers, the hidden field and where the request came from', async () => {
  const { send, saved } = setup()
  for (const change of [
    { name: ' ' }, { email: 'nope' }, { email: 'a@b.example, c@d.example' }, { bakeryName: '' }, { locations: 0 }, { locations: 1.5 }, { locations: 501 },
    { pointOfSale: 'Clover' }, { help: 'x'.repeat(501) }, { [TRAP_FIELD]: 'filled' },
  ]) assert.equal((await send(post({ ...answers, ...change }))).status, 400, JSON.stringify(change).slice(0, 60))
  assert.equal((await send(post(null))).status, 400)
  assert.equal((await send(post(answers, { 'sec-fetch-site': 'cross-site' }))).status, 403)
  assert.equal((await send(post(answers, { 'content-type': 'text/plain' }))).status, 403)
  assert.equal((await send(post({ ...answers, extra: 'x'.repeat(9_000) }))).status, 413)
  assert.equal(saved().length, 0)
  for (const value of ['on', 'true', 1, undefined]) assert.equal(parseEarlyAccess({ ...answers, marketingOptIn: value }).marketingOptIn, false)
})

test('limits hold when requests arrive together on separate servers', async () => {
  const mongo = new FakeMongo()
  const servers = Array.from({ length: 12 }, () => setup({ store: async () => createEarlyAccessStore(mongo.db) }))
  const statuses = await Promise.all(servers.map(({ send }, index) => send(post({ ...answers, email: `person${index}@example.com` })).then(({ status }) => status)))
  assert.equal(statuses.filter((status) => status === 200).length, 5)
  assert.equal(statuses.filter((status) => status === 429).length, 7)
  assert.equal(mongo.collection('earlyAccessRequests').docs.length, 5)
  assert.equal((await servers[0].send(post(answers, { 'x-forwarded-for': '203.0.113.8' }))).status, 200)

  mongo.collection('earlyAccessLimits').docs.find(({ _id }) => String(_id).startsWith('site:'))!.count = 500
  assert.equal((await servers[0].send(post(answers, { 'x-forwarded-for': '203.0.113.9' }))).status, 429)
})

test('one email sent twice at once is stored once', async () => {
  const { send, saved } = setup()
  const statuses = await Promise.all([send(post(answers)), send(post(answers))])
  assert.deepEqual(statuses.map(({ status }) => status), [200, 200])
  assert.equal(saved().length, 1)
})

test('never says a request was saved when storage failed', async (t) => {
  const errors = t.mock.method(console, 'error', () => {})
  const working = createEarlyAccessStore(new FakeMongo().db)
  const broken = [
    async () => { throw new Error('offline alex@example.com') },
    async () => ({ ...working, save: async () => { throw new Error('write failed alex@example.com') } }),
    async () => ({ ...working, takeTurn: async () => { throw new Error('no counter') } }),
  ]
  for (const store of broken) {
    const { send, counted } = setup({ store })
    const response = await send(post(answers))
    assert.equal(response.status, 503)
    assert.match((await response.json()).error, /couldn’t confirm/)
    assert.equal(counted(), 0)
  }
  assert.doesNotMatch(JSON.stringify(errors.mock.calls.map((call) => call.arguments)), /example\.com/)
})

test('only listed user IDs can see, export or delete requests', async () => {
  const { store, saved } = setup()
  await store.save(parseEarlyAccess(answers))
  const actor = (userId: string) => async () => ({ userId, name: 'Someone', email: 'owner@example.com' })
  const remove = (email: string) => new Request('https://doughforge.example/api/admin/early-access', {
    method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }),
  })
  const listed = { ...env, DOUGHFORGE_OWNER_USER_IDS: 'owner-1, owner-2' }

  for (const [settings, who] of [
    [listed, async () => null], [listed, actor('stranger')], [listed, actor('owner')], [listed, actor('owner@example.com')],
    [env, actor('owner-1')], [{ ...env, DOUGHFORGE_OWNER_USER_IDS: ' , ' }, actor('')],
  ] as const) {
    const admin = manageEarlyAccess({ env: settings, actor: who, store: async () => assert.fail('opened storage without access') })
    for (const refused of [await admin.exportCsv(), await admin.remove(remove('alex@example.com'))]) {
      assert.deepEqual([refused.status, await refused.text()], [404, 'Not found'])
      assert.match(refused.headers.get('cache-control')!, /no-store/)
    }
  }
  assert.equal(isSiteOwner(undefined, listed), false)
  assert.equal(saved().length, 1)

  const admin = manageEarlyAccess({ env: listed, actor: actor('owner-2'), store: async () => store })
  const file = await admin.exportCsv()
  assert.equal(file.headers.get('cache-control'), 'private, no-store')
  assert.match(await file.text(), /"alex@example\.com"/)
  assert.deepEqual(await (await admin.remove(remove(' ALEX@example.com'))).json(), { deleted: true })
  assert.deepEqual(await (await admin.remove(remove('alex@example.com'))).json(), { deleted: false })
  assert.equal(saved().length, 0)
})

test('the export never leaves a cell a spreadsheet would run', () => {
  const base = { ...parseEarlyAccess(answers), createdAt: new Date(0), expiresAt: new Date(0) }
  for (const attack of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1+1', '\t=1', '＝1+1', '＋1', '－1', '＠x', '"=1+1']) {
    const line = earlyAccessCsv([{ ...base, name: attack, help: attack }]).split('\r\n')[1]
    assert.ok(line.includes(attack.startsWith('"') ? '"""=1+1"' : `"'${attack}"`), JSON.stringify(attack))
  }
  assert.match(earlyAccessCsv([{ ...base, name: 'Zoë "Z", Baker' }]), /"Zoë ""Z"", Baker"/)
})

test('counts completed forms with no details, and visitors can’t add to the count', async () => {
  const store = new MemoryWorkspaceStore()
  await recordEarlyAccessAnalyticsEvent(store)
  const [{ id: _id, createdAt: _createdAt, ...event }] = await store.listPlatformAnalyticsEvents()
  assert.deepEqual(event, { bakeryId: null, name: 'early_access_requested', path: '/api/early-access', surface: 'doughforge' })
  await assert.rejects(recordPublicAnalyticsEvent(store, { name: 'early_access_requested', path: '/', surface: 'doughforge', slug: '' }, null))

  const mongo = new FakeMongo()
  await mongo.collection('analyticsEvents').insertMany([
    { _id: '1', bakeryId: null, name: 'page_view', path: '/demo' }, { _id: '2', bakeryId: null, name: 'page_view', path: '/' },
    { _id: '3', bakeryId: null, name: 'early_access_requested', path: '/api/early-access' }, { _id: '4', bakeryId: 'b', name: 'page_view', path: '/' },
  ])
  assert.deepEqual(await createEarlyAccessStore(mongo.db).counts(), { landingViews: 1, demoViews: 1, requests: 1 })
})
