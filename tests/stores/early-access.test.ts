import assert from 'node:assert/strict'
import test from 'node:test'
import { adminList } from '../../lib/earlyAccess/adminList'
import { CONSENT_TEXT, CONSENT_VERSION } from '../../lib/earlyAccess/consent'
import { EARLY_ACCESS_CONTACT, isContactReady } from '../../lib/earlyAccess/contact'
import { marketingCsv } from '../../lib/earlyAccess/csv'
import { isSiteOwner, openEarlyAccess } from '../../lib/earlyAccess/gate'
import { exportMarketingList, requestEarlyAccess, unsubscribe } from '../../lib/earlyAccess/handlers'
import { createEarlyAccessStore } from '../../lib/earlyAccess/store'
import { requestKey } from '../../lib/admin/invites'
import { mayReceiveMarketing, RETENTION_MONTHS, SAVED_MESSAGE, TRAP_FIELD, type EarlyAccessStore } from '../../lib/earlyAccess/types'
import { unsubscribeLink } from '../../lib/earlyAccess/unsubscribe'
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
  name: 'Alex Sample', email: 'alex@example.com', bakeryName: 'Sample Street Bakery', marketingOptIn: false, consentVersion: CONSENT_VERSION,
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
    sender: () => assert.fail('email isn’t set up here'), afterSavingMs: 0,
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
  // The company may not exist yet, so the form can't claim it does.
  assert.deepEqual(EARLY_ACCESS_CONTACT, { operatorName: 'DoughForge', contactEmail: 'hello@doughforge.com' })
})

test('the server refuses requests while the form is closed', async () => {
  for (const options of [{ env: { ...env, EARLY_ACCESS_ENABLED: '' } }, { contact: { ...contact, operatorName: '' } }]) {
    const closed = setup({ ...options, store: async () => assert.fail('the closed form opened storage') })
    const response = await closed.send(post(answers))
    assert.equal(response.status, 503)
    assert.match((await response.json()).error, /Nothing was saved/)
  }
})

test('the marketing wording says what is sent and that people can stop it', () => {
  assert.match(CONSENT_TEXT, /early access news, product updates and marketing from DoughForge\. I can unsubscribe at any time/)
})

test('saves only the listed answers, for 24 months, outside bakery data', async () => {
  const { send, saved, mongo } = setup()
  assert.equal((await send(post({ ...answers, email: ' Alex@Example.com ', bakeryId: 'x', role: 'owner' }))).status, 200)
  const [{ createdAt, expiresAt, ...row }] = saved()
  assert.deepEqual(row, {
    _id: 'alex@example.com', name: 'Alex Sample', bakeryName: 'Sample Street Bakery', consent: null,
  })
  const days = ((expiresAt as Date).getTime() - (createdAt as Date).getTime()) / 86_400_000
  assert.equal(RETENTION_MONTHS, 24)
  assert.ok(days === 730 || days === 731)
  assert.ok(!(TENANT_COLLECTIONS as readonly string[]).includes('earlyAccessRequests'))
  assert.doesNotMatch(JSON.stringify(mongo.collection('earlyAccessLimits').docs), /203\.0\.113\.7/)
})

test('new and repeat emails get the same reply, and a repeat keeps the first answers', async () => {
  const { send, saved, counted } = setup()
  const first = await send(post(answers))
  const repeat = await send(post({ ...answers, name: 'Someone Else' }))
  assert.equal(repeat.status, first.status)
  assert.deepEqual([...repeat.headers], [...first.headers])
  const [before, after] = [await first.json(), await repeat.json()]
  assert.equal(before.message, SAVED_MESSAGE)
  assert.equal(after.message, before.message)
  assert.deepEqual(Object.keys(after), Object.keys(before))
  assert.equal(saved().length, 1)
  assert.equal(saved()[0].name, 'Alex Sample')
  assert.equal(saved()[0].consent, null)
  assert.equal(counted(), 2)
})

test('campaign tags are cleaned and saved with the first request only', async () => {
  const { send, saved, store } = setup()
  const utm = { utm_source: 'facebook', utm_medium: 'paid', utm_campaign: '<spring>', utm_term: 't'.repeat(300), utm_content: '-video' }
  const kept = { ...utm, utm_campaign: 'spring', utm_term: 't'.repeat(100) }
  const first = await send(post({ ...answers, marketingOptIn: true, utm: { ...utm, extra: 'x' } }))
  assert.deepEqual(saved()[0].utm, kept)
  const repeat = await send(post({ ...answers, utm: { utm_source: 'other' } }))
  assert.equal((await repeat.json()).message, (await first.json()).message)
  assert.deepEqual(saved()[0].utm, kept)

  // Unusable tags never stop a signup, and a later visit doesn't add tags to an untagged one.
  assert.equal((await send(post({ ...answers, email: 'plain@example.com', utm: { utm_source: { $ne: '' } } }))).status, 200)
  await send(post({ ...answers, email: 'plain@example.com', utm }))
  assert.ok(!('utm' in saved()[1]))

  const requests = await store.list()
  const rows = (search: string) => adminList({ requests, states: new Map(), demos: [], timeZone: 'UTC', search, now: new Date() })
  assert.deepEqual(rows('plain').map(({ campaign }) => campaign), ['None'])
  assert.match(rows('SPRING')[0].campaign, /^source: facebook · medium: paid · campaign: spring/)
  assert.match(marketingCsv(requests, () => ''), /"utm_source","utm_medium","utm_campaign","utm_term","utm_content"\r\n.*"facebook","paid","spring","t+","'-video"/)

  await store.remove('alex@example.com')
  assert.doesNotMatch(JSON.stringify(saved()), /facebook/)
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
    { name: 'x'.repeat(81) }, { email: 'nope' }, { email: '' }, { email: 'a@b.example, c@d.example' }, { bakeryName: 'x'.repeat(121) }, { [TRAP_FIELD]: 'filled' },
  ]) assert.equal((await send(post({ ...answers, ...change }))).status, 400, JSON.stringify(change).slice(0, 60))
  assert.equal((await send(post(null))).status, 400)
  assert.equal((await send(post(answers, { 'sec-fetch-site': 'cross-site' }))).status, 403)
  assert.equal((await send(post(answers, { 'content-type': 'text/plain' }))).status, 403)
  assert.equal((await send(post({ ...answers, extra: 'x'.repeat(9_000) }))).status, 413)
  assert.equal(saved().length, 0)
  for (const value of ['on', 'true', 1, undefined]) assert.equal(parseEarlyAccess({ ...answers, marketingOptIn: value }).agreedTo, null)
  // Only the email is needed.
  assert.deepEqual(parseEarlyAccess({ email: 'alex@example.com' }), { email: 'alex@example.com', name: '', bakeryName: '', agreedTo: null })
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

const agree = { ...answers, marketingOptIn: true }

test('consent keeps the wording and the time, and only an explicit yes to a known wording counts', async () => {
  const { store, saved } = setup()
  await store.save(parseEarlyAccess(agree))
  const [row] = saved()
  assert.deepEqual(row.consent, { version: CONSENT_VERSION, at: row.createdAt })

  for (const consentVersion of [undefined, '', '2025-01-01', 'toString', ['2026-12-27']]) {
    assert.equal(parseEarlyAccess({ ...agree, consentVersion }).agreedTo, null, String(consentVersion))
  }
  // Joining again without the box ticked doesn't take the agreement away.
  await store.save(parseEarlyAccess(answers))
  assert.equal((await store.list())[0].consent?.version, CONSENT_VERSION)
})

test('people who joined under older wording never count as agreeing, but can agree later', async () => {
  const { store, mongo } = setup()
  const later = new Date(Date.now() + 86_400_000)
  await mongo.collection('earlyAccessRequests').insertMany([
    { _id: 'old-yes@example.com', name: 'Old', bakeryName: 'Old Bakery', locations: 1, pointOfSale: 'None', help: '', marketingOptIn: true, createdAt: new Date(), expiresAt: later },
    { _id: 'unknown@example.com', name: '', bakeryName: '', consent: { version: '2020-01-01', at: new Date() }, createdAt: new Date(), expiresAt: later },
  ])
  assert.deepEqual((await store.list()).map(({ consent }) => consent), [null, null])
  assert.doesNotMatch(marketingCsv(await store.list(), () => ''), /@/)

  await store.save(parseEarlyAccess({ ...agree, email: 'old-yes@example.com', name: 'Someone Else' }))
  const person = (await store.list()).find(({ email }) => email === 'old-yes@example.com')!
  assert.deepEqual([person.name, person.consent?.version], ['Old', CONSENT_VERSION])
})

const unsubscribeRequest = (token: unknown, headers: Record<string, string> = {}) => new Request('https://doughforge.example/api/unsubscribe', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers }, body: JSON.stringify({ token }),
})
const tokenFor = (email: string, secret = env.BETTER_AUTH_SECRET) => unsubscribeLink('https://doughforge.example', secret, email).split('#token=')[1]

test('unsubscribing lasts through joining again, being deleted and being added back', async () => {
  const { store, mongo } = setup()
  // Works with the form closed and everything switched off.
  const stop = unsubscribe({ env: { ...env, EARLY_ACCESS_ENABLED: '', DOUGHFORGE_KILL_SWITCH: 'all' }, db: async () => mongo.db })
  await store.save(parseEarlyAccess(agree))
  assert.equal(mayReceiveMarketing((await store.list())[0]), true)

  const link = unsubscribeLink('https://doughforge.example', env.BETTER_AUTH_SECRET, 'Alex@Example.com')
  assert.match(link, /^https:\/\/doughforge\.example\/unsubscribe#token=/)
  assert.doesNotMatch(link + Buffer.from(tokenFor('alex@example.com').split('.')[0], 'base64url'), /alex/i)
  assert.equal((await stop(unsubscribeRequest(tokenFor('alex@example.com')))).status, 200)
  const first = mongo.collection('marketingOptOuts').docs[0].at

  const blocked = async () => {
    const [person] = await store.list()
    assert.ok(person.unsubscribedAt)
    assert.equal(mayReceiveMarketing(person), false)
    assert.doesNotMatch(marketingCsv(await store.list(), () => ''), /alex/)
  }
  await blocked()
  await store.save(parseEarlyAccess(agree))
  await blocked()
  await store.remove('alex@example.com')
  await store.save(parseEarlyAccess(agree))
  await blocked()
  assert.equal((await stop(unsubscribeRequest(tokenFor('alex@example.com')))).status, 200)
  assert.deepEqual(mongo.collection('marketingOptOuts').docs, [{ _id: requestKey('alex@example.com'), at: first }])
})

test('unsubscribe links can’t be guessed or changed, and the answer never says who is on the list', async () => {
  const { store, mongo } = setup()
  const stop = unsubscribe({ env, db: async () => mongo.db })
  await store.save(parseEarlyAccess(agree))
  const good = tokenFor('alex@example.com')
  const [payload, signature] = good.split('.')
  const other = tokenFor('sam@example.com').split('.')[0]
  for (const token of [undefined, '', 'x', payload, `${other}.${signature}`, `${payload}.${'A'.repeat(43)}`, `${good}.x`, tokenFor('alex@example.com', 'another-made-up-secret-000000000'), 'x'.repeat(5_000)]) {
    assert.equal((await stop(unsubscribeRequest(token))).status, 404, String(token).slice(0, 40))
  }
  assert.equal(mongo.collection('marketingOptOuts').docs.length, 0)
  assert.equal((await stop(unsubscribeRequest(good, { 'sec-fetch-site': 'cross-site' }))).status, 403)

  const listed = await stop(unsubscribeRequest(good))
  const stranger = await stop(unsubscribeRequest(tokenFor('nobody@example.com')))
  assert.deepEqual([listed.status, await listed.text(), [...listed.headers]], [stranger.status, await stranger.text(), [...stranger.headers]])
})

test('only listed user IDs can export, and each export is logged', async () => {
  const { store, mongo } = setup()
  await store.save(parseEarlyAccess(agree))
  await store.save(parseEarlyAccess({ ...answers, email: 'no-thanks@example.com' }))
  const actor = (userId: string) => async () => ({ userId, name: 'Someone', email: 'owner@example.com' })
  const listed = { ...env, DOUGHFORGE_OWNER_USER_IDS: 'owner-1, owner-2', BETTER_AUTH_URL: 'https://doughforge.example' }

  for (const [settings, who] of [
    [listed, async () => null], [listed, actor('stranger')], [listed, actor('owner')], [listed, actor('owner@example.com')],
    [env, actor('owner-1')], [{ ...env, DOUGHFORGE_OWNER_USER_IDS: ' , ' }, actor('')],
  ] as const) {
    const closed = async () => assert.fail('opened storage without access')
    const refused = await exportMarketingList({ env: settings, actor: who, store: closed, db: closed })()
    assert.deepEqual([refused.status, await refused.text()], [404, 'Not found'])
    assert.match(refused.headers.get('cache-control')!, /no-store/)
  }
  assert.equal(isSiteOwner(undefined, listed), false)
  assert.equal(mongo.collection('adminAudit').docs.length, 0)

  const file = await exportMarketingList({ env: listed, actor: actor('owner-2'), store: async () => store, db: async () => mongo.db })()
  assert.equal(file.headers.get('cache-control'), 'private, no-store')
  const text = await file.text()
  assert.match(text, /"alex@example\.com".*"2026-12-27","https:\/\/doughforge\.example\/unsubscribe#token=/)
  assert.doesNotMatch(text, /no-thanks/)
  assert.deepEqual(mongo.collection('adminAudit').docs.map(({ action, actorId, phase }) => [action, actorId, phase]), [
    ['export-marketing-list', 'owner-2', 'started'], ['export-marketing-list', 'owner-2', 'done'],
  ])
})

test('the export never leaves a cell a spreadsheet would run', () => {
  const base = { email: 'alex@example.com', name: '', bakeryName: '', consent: { version: CONSENT_VERSION, at: new Date(0) }, welcome: null, unsubscribedAt: null, createdAt: new Date(0), expiresAt: new Date(0) }
  for (const attack of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1+1', '\t=1', '＝1+1', '＋1', '－1', '＠x', '"=1+1']) {
    const line = marketingCsv([{ ...base, name: attack, bakeryName: attack }], () => '').split('\r\n')[1]
    assert.ok(line.includes(attack.startsWith('"') ? '"""=1+1"' : `"'${attack}"`), JSON.stringify(attack))
  }
  assert.match(marketingCsv([{ ...base, name: 'Zoë "Z", Baker' }], () => ''), /"Zoë ""Z"", Baker"/)
})

test('a database that doesn’t answer gives a clear reply before the site’s time limit', async (t) => {
  t.mock.method(console, 'error', () => {})
  const never = () => new Promise<never>(() => {})
  const started = Date.now()
  const [asked, stopped] = await Promise.all([
    setup({ store: never }).send(post(answers)),
    unsubscribe({ env, db: never })(unsubscribeRequest(tokenFor('alex@example.com'))),
  ])
  assert.ok(Date.now() - started < 9_000)
  assert.deepEqual([asked.status, stopped.status], [503, 503])
  assert.match((await asked.json()).error, /try again/)
  assert.match((await stopped.json()).error, /try again/)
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
