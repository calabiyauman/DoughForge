import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { requireSiteOwner, siteOwner } from '@/lib/admin/access'
import { accountCounts, listAccounts } from '@/lib/admin/accounts'
import { adminActions } from '@/lib/admin/actions'
import { auditLog } from '@/lib/admin/audit'
import { authGuards } from '@/lib/admin/authGuards'
import { bakeryDetail, listBakeries } from '@/lib/admin/bakeries'
import { bakeryBudgetUsd } from '@/lib/admin/budget'
import { ensureAdminIndexes } from '@/lib/admin/database'
import { INVITE_HEADER, inviteFromHash } from '@/lib/admin/inviteLink'
import { INVITE_DAYS, inviteStore, isInviteOnly, requestKey } from '@/lib/admin/invites'
import { adminOverview } from '@/lib/admin/overview'
import { eventGroups, pageViewReport, parseRange } from '@/lib/admin/pageViews'
import { PASSWORD_TRIES, type Auth } from '@/lib/admin/password'
import { tidyRollout, rolloutRequests } from '@/lib/admin/rollout'
import { allowedSession, setAccountSuspended, setBakerySuspended } from '@/lib/admin/suspension'
import { assistantAccess } from '@/lib/assistant/access'
import { demoBooking } from '@/lib/demoBooking/handlers'
import { demoStore } from '@/lib/demoBooking/store'
import { CONSENT_VERSION } from '@/lib/earlyAccess/consent'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'
import { requestEarlyAccess } from '@/lib/earlyAccess/handlers'
import { createEarlyAccessStore } from '@/lib/earlyAccess/store'
import type { EmailMessage, SendResult } from '@/lib/orderEmail/resend'
import { WorkspaceSuspendedError } from '@/lib/workspace/errors'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { completeOnboarding, createPublicShopRequest, getPublicBakerySite, getPublicStorefront, getWorkspaceSnapshot } from '@/lib/workspace/service'
import { defaultHours, parseOnboardingInput } from '@/lib/workspace/validation'
import { bakeryFor, order } from '../helpers/assistantFixture'
import { FakeMongo } from '../helpers/FakeMongo'

const root = path.join(__dirname, '..', '..')
const site = 'https://doughforge.example.test'
const password = 'correct horse battery'
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

// Real Better Auth with its own in-memory adapter, and the same hooks the app installs.
async function setup(flags: Record<string, string> = {}) {
  const mongo = new FakeMongo()
  const env: Record<string, string | undefined> = {
    MONGODB_URI: 'mongodb://unused.invalid', MONGODB_DB: 'unused', BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-0123456789', BETTER_AUTH_URL: site, ...flags,
  }
  const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET, baseURL: site, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true }, rateLimit: { enabled: false }, ...authGuards(mongo.db, env),
  }) as unknown as Auth
  await ensureAdminIndexes(mongo.db)

  const post = (address: string, body: unknown, headers: Record<string, string> = {}) => auth.handler(new Request(`${site}/api/auth${address}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: site, ...headers }, body: JSON.stringify(body),
  }))
  const cookieOf = (response: Response) => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
  async function signUp(name: string, headers: Record<string, string> = {}) {
    const email = `${name}@example.test`
    const response = await post('/sign-up/email', { name, email, password }, headers)
    const body = await response.json()
    return { status: response.status, message: body.message as string, email, id: body.user?.id as string, cookie: cookieOf(response) }
  }
  const signIn = (email: string) => post('/sign-in/email', { email, password })
  const session = async (cookie: string) => allowedSession(mongo.db, await auth.api.getSession({ headers: new Headers({ cookie }) }))

  const earlyAccess = createEarlyAccessStore(mongo.db)
  const mail: { sent: EmailMessage[]; result: SendResult } = { sent: [], result: { state: 'sent', messageId: 'made-up' } }
  const act = adminActions({
    env, db: async () => mongo.db, auth: async () => auth, earlyAccess: async () => earlyAccess,
    emails: () => ({ send: async message => { mail.sent.push(message); return mail.result } }),
    actor: async () => {
      const found = await session(current.cookie)
      return found && { userId: found.user.id, email: found.user.email, name: found.user.name }
    },
  })
  const current = { cookie: '' }
  async function send(cookie: string, body: unknown, headers: Record<string, string> = {}) {
    current.cookie = cookie
    const response = await act(new Request(`${site}/api/admin/actions`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: site, 'sec-fetch-site': 'same-origin', cookie, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }))
    const text = await response.text()
    return { status: response.status, headers: response.headers, text, body: text.startsWith('{') ? JSON.parse(text) : null }
  }
  return { mongo, db: mongo.db, env, auth, earlyAccess, mail, signUp, signIn, session, send, store: new MongoWorkspaceStore(mongo.db) }
}

// With ownerFirst, the owner's account is older than the flags, as on the live site.
async function withOwner(flags: Record<string, string> = {}, ownerFirst = false) {
  const app = await setup(ownerFirst ? {} : flags)
  const owner = await app.signUp('site-owner')
  Object.assign(app.env, flags)
  app.env.DOUGHFORGE_OWNER_USER_IDS = owner.id
  return { ...app, owner }
}

const request = (name: string) => ({
  name, email: `${name}@example.test`, bakeryName: `${name} bakery`, agreedTo: null,
})

test('only a listed site owner gets in, and everyone else gets the same plain 404', async () => {
  const { send, signUp, owner, env, db, store } = await withOwner()
  const baker = await signUp('baker')
  await bakeryFor(store, baker.id)
  const body = { action: 'suspend-account', target: owner.id, reason: 'Trying it', password }
  for (const cookie of ['', baker.cookie, 'better-auth.session_token=made-up']) {
    for (const headers of [{}, { origin: 'https://elsewhere.example' }] as Record<string, string>[]) {
      const refused = await send(cookie, body, headers)
      assert.deepEqual([refused.status, refused.text], [404, 'Not found'])
      assert.match(refused.headers.get('cache-control')!, /no-store/)
      assert.match(refused.headers.get('x-robots-tag')!, /noindex/)
    }
  }
  env.DOUGHFORGE_OWNER_USER_IDS = ''
  assert.equal((await send(owner.cookie, body)).status, 404)
  assert.equal((await auditLog(db, 1)).total, 0)

  const person = async () => ({ userId: 'one', email: '', name: '' })
  assert.equal(await siteOwner(person, { ...env, DOUGHFORGE_OWNER_USER_IDS: 'two' }), null)
  assert.equal((await siteOwner(person, { ...env, DOUGHFORGE_OWNER_USER_IDS: 'two, one' }))?.userId, 'one')
  assert.equal(await siteOwner(person, { DOUGHFORGE_OWNER_USER_IDS: 'one' }), null)
  assert.equal(await siteOwner(async () => { throw new Error('must not be asked') }, env), null)
})

test('every admin page checks for the owner itself, and every admin API is guarded', async () => {
  const files = (folder: string, name: string) => readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter(file => path.basename(file) === name).map(file => path.join(folder, file).split(path.sep).join('/'))
  const pages = files('app/admin', 'page.tsx')
  assert.ok(pages.length >= 7)
  for (const page of pages) assert.match(read(page), /await requireSiteOwner\(\)/, page)
  // Only /account shows someone their own ID.
  assert.doesNotMatch(read('app/admin/early-access/page.tsx'), /userId|isSiteOwner|redirect\(/)
  assert.match(read('app/admin/early-access/layout.tsx'), /\(owner\)\/layout/)
  assert.match(read('app/admin/layout.tsx'), /await requireSiteOwner\(\)/)
  // The title would name the page to people who only get a 404.
  for (const page of [...pages, 'app/admin/layout.tsx']) assert.doesNotMatch(read(page), /const metadata/, page)
  assert.match(read('lib/admin/access.ts'), /index: false/)
  assert.match(read('app/api/admin/actions/route.ts'), /POST = adminActions\(/)

  const saved = process.env.DOUGHFORGE_OWNER_USER_IDS
  delete process.env.DOUGHFORGE_OWNER_USER_IDS
  try {
    await assert.rejects(requireSiteOwner(), /NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK;404/)
  } finally {
    if (saved !== undefined) process.env.DOUGHFORGE_OWNER_USER_IDS = saved
  }
})

test('the owner is refused from another site, with the wrong type, or with too much data', async () => {
  const { send, signUp, owner, session } = await withOwner()
  const baker = await signUp('baker')
  const body = { action: 'suspend-account', target: baker.id, reason: 'Broke the terms', password }
  for (const headers of [{ origin: 'https://elsewhere.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'content-type': 'text/plain' }] as Record<string, string>[]) {
    assert.equal((await send(owner.cookie, body, headers)).status, 403, JSON.stringify(headers))
  }
  assert.equal((await send(owner.cookie, { ...body, reason: 'x'.repeat(20_000) })).status, 413)
  for (const bad of ['not json', { action: 'delete-account', target: baker.id }, { action: 'suspend-account' }]) assert.equal((await send(owner.cookie, bad)).status, 400)
  assert.ok(await session(baker.cookie))
})

test('the owner can unsubscribe and delete people on the list, and both are logged without their email', async () => {
  const { send, signUp, owner, earlyAccess, db, mongo } = await withOwner()
  const baker = await signUp('baker')
  await earlyAccess.save({ ...request('rosa'), agreedTo: CONSENT_VERSION })
  const demos = demoStore(db)
  await demos.request('demo-1', { email: 'rosa@example.test', name: 'rosa', bakeryName: '' }, { phone: '', timeZone: 'UTC' })
  const target = requestKey('rosa@example.test')
  for (const body of [{ action: 'stop-marketing', target }, { action: 'delete-request', target }, { action: 'cancel-demo', target: 'demo-1' }, { action: 'save-demo-settings', target: 'settings' }]) {
    for (const cookie of ['', baker.cookie]) assert.deepEqual([(await send(cookie, body)).status, (await send(cookie, body)).text], [404, 'Not found'])
  }
  assert.equal((await send(owner.cookie, { action: 'stop-marketing', target })).status, 200)
  assert.ok((await earlyAccess.list())[0].unsubscribedAt)

  const nextMonth = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
  assert.equal((await send(owner.cookie, { action: 'set-demo-time', target: 'demo-1', date: nextMonth, time: '10:00' })).status, 200)
  // They'd turn up to a demo nobody told them was off.
  assert.match((await send(owner.cookie, { action: 'delete-request', target })).body.error, /demo coming up/)
  assert.equal((await earlyAccess.list()).length, 1)
  assert.equal((await send(owner.cookie, { action: 'cancel-demo', target: 'demo-1' })).status, 200)
  assert.equal((await send(owner.cookie, { action: 'delete-request', target })).status, 200)
  assert.deepEqual([await earlyAccess.list(), await demos.list()], [[], []])
  assert.doesNotMatch(JSON.stringify(mongo.collection('adminAudit').docs), /rosa/)
  assert.deepEqual((await auditLog(db, 1)).rows.map(({ action, outcome }) => [action, outcome]).sort(), [
    ['cancel-demo', 'done'], ['delete-request', 'done'], ['delete-request', 'failed'], ['set-demo-time', 'done'], ['stop-marketing', 'done'],
  ])
})

test('only the owner can send a confirmation again, and the log says how it went without the email', async () => {
  const { send, signUp, owner, env, earlyAccess, mail, db, mongo } = await withOwner({ EARLY_ACCESS_ENABLED: 'true' })
  const baker = await signUp('baker')
  await earlyAccess.save(request('rosa'))
  const body = { action: 'send-welcome', target: requestKey('rosa@example.test') }
  const state = async () => (await earlyAccess.list())[0].welcome?.state

  assert.match((await send(owner.cookie, body)).body.error, /Email isn’t set up or is switched off/)
  assert.equal(await state(), undefined)
  Object.assign(env, { RESEND_API_KEY: 'made-up-key', AUTH_EMAIL_FROM: 'DoughForge <accounts@example.test>' })
  for (const cookie of ['', baker.cookie]) assert.deepEqual([(await send(cookie, body)).status, (await send(cookie, body)).text], [404, 'Not found'])
  assert.equal(mail.sent.length, 0)

  mail.result = { state: 'failed', failure: 'rejected' }
  assert.match((await send(owner.cookie, body)).body.error, /Not sent/)
  assert.equal(await state(), 'failed')
  mail.result = { state: 'unknown' }
  assert.match((await send(owner.cookie, body)).body.message, /couldn’t confirm/)
  assert.equal(await state(), 'unknown')
  mail.result = { state: 'sent', messageId: 'made-up' }
  // No waiting time and no daily limit for the owner.
  for (let time = 0; time < 5; time++) assert.match((await send(owner.cookie, body)).body.message, /^Sent to rosa@example\.test/)
  assert.equal(await state(), 'sent')
  assert.ok(mail.sent.every(({ to }) => to === 'rosa@example.test'))
  assert.equal(new Set(mail.sent.map(({ idempotencyKey }) => idempotencyKey)).size, 7)

  assert.equal((await send(owner.cookie, { ...body, target: requestKey('nobody@example.test') })).status, 404)
  assert.deepEqual((await auditLog(db, 1)).rows.map(({ action, outcome }) => `${action} ${outcome}`).sort(), [...Array(6).fill('send-welcome done'), ...Array(2).fill('send-welcome failed')])
  assert.doesNotMatch(JSON.stringify(mongo.collection('adminAudit').docs), /rosa/)
})

test('suspending an account ends every session at once, and only a reactivation lets it back', async () => {
  const { send, signUp, signIn, owner, session, db, auth, mongo } = await withOwner()
  const baker = await signUp('baker')
  const second = (await signIn(baker.email)).headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
  assert.ok(await session(baker.cookie) && await session(second))

  const suspended = await send(owner.cookie, { action: 'suspend-account', target: baker.id, reason: 'Broke the terms', password })
  assert.equal(suspended.status, 200, suspended.text)
  assert.equal(await session(baker.cookie), null)
  assert.equal(await session(second), null)
  assert.equal(await auth.api.getSession({ headers: new Headers({ cookie: baker.cookie }) }), null)
  const refused = await signIn(baker.email)
  assert.equal(refused.status, 403)
  assert.match((await refused.json()).message, /suspended/)
  assert.equal((await listAccounts(auth, db, 'baker', 1)).rows[0].suspended, true)

  // A session that survived is refused too, and so is anyone whose record can't be read.
  const live = { user: { id: baker.id } }
  assert.equal(await allowedSession(db, live), null)
  await mongo.collection('accountAccess').updateOne({ _id: baker.id }, { $set: { suspended: 'broken' } })
  assert.equal(await allowedSession(db, live), null)
  const broken = { collection: () => ({ findOne: async () => { throw new Error('database down') } }) }
  await assert.rejects(allowedSession(broken as never, live), /database down/)

  assert.equal((await send(owner.cookie, { action: 'reactivate-account', target: baker.id, reason: 'Sorted out', password })).status, 200)
  assert.equal((await signIn(baker.email)).status, 200)
  assert.equal(await session(baker.cookie), null)
})

test('nobody can suspend themselves or another site owner', async () => {
  const { send, signUp, owner, env, session } = await withOwner()
  const other = await signUp('other-owner')
  env.DOUGHFORGE_OWNER_USER_IDS = `${owner.id},${other.id}`
  for (const target of [owner.id, other.id]) {
    assert.equal((await send(owner.cookie, { action: 'suspend-account', target, reason: 'Testing', password })).status, 400)
  }
  assert.ok(await session(owner.cookie) && await session(other.cookie))
})

test('a wrong password changes nothing, and guessing is limited', async () => {
  const { send, signUp, owner, session, db } = await withOwner()
  const baker = await signUp('baker')
  const body = { action: 'sign-out-account', target: baker.id, reason: 'Lost laptop' }
  assert.equal((await send(owner.cookie, { ...body, reason: '', password })).status, 400)
  assert.equal((await send(owner.cookie, body)).status, 400)
  // A right password doesn't use up a try.
  assert.equal((await send(owner.cookie, { ...body, target: owner.id, action: 'reactivate-account', password })).status, 200)
  const tries = await Promise.all(Array.from({ length: PASSWORD_TRIES + 3 }, () => send(owner.cookie, { ...body, password: 'wrong password' })))
  assert.deepEqual(tries.map(({ status }) => status).sort(), [...Array(PASSWORD_TRIES).fill(403), 429, 429, 429])
  assert.equal((await send(owner.cookie, { ...body, password })).status, 429)
  assert.ok(await session(baker.cookie))
  assert.equal((await auditLog(db, 1)).total, 1)
})

test('a suspended bakery is closed to its team, the assistant and the public', async () => {
  const { send, owner, store, db, mongo } = await withOwner()
  const { bakery, actor } = await bakeryFor(store, 'baker')
  await store.updateStorefront(bakery.id, { ...bakery.storefront, slug: 'little-loaves', enabled: true, siteEnabled: true }, new Date().toISOString())
  assert.ok(await getPublicStorefront(store, 'little-loaves'))
  assert.ok(await getPublicBakerySite(store, 'little-loaves'))

  const change = (action: string) => send(owner.cookie, { action, target: bakery.id, reason: 'Checking', password })
  assert.equal((await change('suspend-bakery')).status, 200)
  const refused = (error: unknown) => error instanceof WorkspaceSuspendedError && error.status === 403 && error.digest === 'bakery_suspended'
  await assert.rejects(store.findMembership(actor.userId, bakery.id), refused)
  await assert.rejects(getWorkspaceSnapshot(store, actor), refused)
  await assert.rejects(assistantAccess(store, actor), refused)
  // They can't get round it by setting up another bakery.
  await assert.rejects(completeOnboarding(store, actor, parseOnboardingInput({
    name: 'Second', timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: bakery.hours,
    goals: { weeklyOrders: 1, weeklyRevenueCents: 100 }, voiceSample: '', defaultLeadTimeHours: 24, locations: [{ name: 'Main', city: 'Boston', region: 'MA' }],
  })), refused)
  assert.equal(await mongo.collection('bakeries').countDocuments(), 1)
  await assert.rejects(getPublicStorefront(store, 'little-loaves'), { status: 404 })
  await assert.rejects(getPublicBakerySite(store, 'little-loaves'), { status: 404 })
  await assert.rejects(createPublicShopRequest(store, 'little-loaves', {} as never), { status: 404 })
  // Their own settings are kept for later.
  assert.equal((await store.getBakery(bakery.id))?.storefront.enabled, true)

  assert.equal((await change('reactivate-bakery')).status, 200)
  assert.ok(await getWorkspaceSnapshot(store, actor))
  assert.ok(await getPublicStorefront(store, 'little-loaves'))

  await setBakerySuspended(db, bakery.id, true)
  await store.deleteBakeryTenant(bakery.id)
  assert.equal(await mongo.collection('bakeryControls').countDocuments(), 0)
})

test('someone in two bakeries keeps the open one but is never moved to it silently', async () => {
  const { store, db } = await setup()
  const first = await bakeryFor(store, 'baker')
  const second = await bakeryFor(store, 'baker')
  await setBakerySuspended(db, second.bakery.id, true)
  assert.deepEqual((await store.findMembershipsByUser('baker')).map(({ bakeryId }) => bakeryId), [first.bakery.id])
  await setBakerySuspended(db, second.bakery.id, false)
  await setBakerySuspended(db, first.bakery.id, true)
  await assert.rejects(store.findMembershipsByUser('baker'), WorkspaceSuspendedError)
  assert.ok(await store.findMembership('baker', second.bakery.id))
})

test('budgets and notes are saved, bounded and logged without the note text', async () => {
  const { send, owner, store, db, auth } = await withOwner()
  const { bakery } = await bakeryFor(store, owner.id)
  const budget = (budgetUsd: unknown) => send(owner.cookie, { action: 'set-bakery-budget', target: bakery.id, budgetUsd, reason: 'Trial' })
  assert.equal(await bakeryBudgetUsd(db, bakery.id), null)
  for (const bad of [-1, 10_001, '5', 1.234, undefined]) assert.equal((await budget(bad)).status, 400)
  assert.equal((await budget(25.5)).status, 200)
  assert.equal(await bakeryBudgetUsd(db, bakery.id), 25.5)
  // Setting a budget on its own must not suspend the bakery.
  assert.ok(await store.findMembership(owner.id, bakery.id))
  assert.equal((await budget(null)).status, 200)
  assert.equal(await bakeryBudgetUsd(db, bakery.id), null)

  assert.equal((await send(owner.cookie, { action: 'add-bakery-note', target: bakery.id, note: 'Call back in May' })).status, 200)
  const { notes } = await bakeryDetail(auth, db, bakery.id)
  assert.equal(notes[0].text, 'Call back in May')
  assert.equal((await send(owner.cookie, { action: 'delete-bakery-note', target: bakery.id, noteId: notes[0].id })).status, 200)
  assert.equal((await bakeryDetail(auth, db, bakery.id)).notes.length, 0)

  const { rows } = await auditLog(db, 1)
  assert.deepEqual(rows.map(({ action }) => action), ['delete-bakery-note', 'add-bakery-note', 'set-bakery-budget', 'set-bakery-budget'])
  assert.deepEqual([rows[3].actorId, rows[3].targetId, rows[3].reason, rows[3].detail, rows[3].outcome], [owner.id, bakery.id, 'Trial', '$25.5 a month', 'done'])
  assert.doesNotMatch(JSON.stringify(rows), /Call back/)
})

test('a change that can’t be logged doesn’t happen, and a failed one is logged as failed', async () => {
  const { send, signUp, owner, mongo, session, db } = await withOwner()
  const baker = await signUp('baker')
  const body = { action: 'suspend-account', target: baker.id, reason: 'Checking', password }
  const audit = mongo.collection('adminAudit')
  const insert = audit.insertOne
  audit.insertOne = async () => { throw new Error('log unavailable') }
  assert.equal((await send(owner.cookie, body)).status, 500)
  assert.ok(await session(baker.cookie))
  audit.insertOne = insert

  const access = mongo.collection('accountAccess')
  access.updateOne = async () => { throw new Error('write failed') }
  assert.equal((await send(owner.cookie, body)).status, 500)
  assert.equal((await auditLog(db, 1)).rows[0].outcome, 'failed')
})

test('invite links work once, expire, and are never stored', async () => {
  const { send, signUp, owner, earlyAccess, db, mongo, env } = await withOwner()
  await earlyAccess.save(request('rosa'))
  const key = requestKey('Rosa@Example.test')
  const invites = inviteStore(db)
  env.SIGNUP_INVITE_ONLY = 'true'
  const invite = async () => {
    const { status, body } = await send(owner.cookie, { action: 'create-invite', target: key })
    assert.equal(status, 200)
    assert.ok(body.link.startsWith(`${site}/sign-up#invite=`))
    return inviteFromHash(new URL(body.link).hash)!
  }

  assert.equal((await signUp('uninvited')).status, 403)
  assert.equal((await signUp('uninvited', { [INVITE_HEADER]: 'x'.repeat(43) })).status, 403)
  const old = await invite()
  const token = await invite()
  assert.doesNotMatch(JSON.stringify(mongo.collection('signupInvites').docs), new RegExp(`${token}|${old}|rosa`, 'i'))
  assert.doesNotMatch(JSON.stringify(mongo.collection('adminAudit').docs), new RegExp(`${token}|rosa`, 'i'))
  assert.equal((await signUp('rosa', { [INVITE_HEADER]: old })).status, 403)
  assert.equal((await rolloutRequests(earlyAccess, invites))[0].status, 'invited')

  // Two people racing with one link: one account.
  const results = await Promise.all([signUp('rosa', { [INVITE_HEADER]: token }), signUp('friend', { [INVITE_HEADER]: token })])
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 403])
  assert.equal((await signUp('third', { [INVITE_HEADER]: token })).status, 403)
  assert.equal((await rolloutRequests(earlyAccess, invites))[0].status, 'joined')
  assert.equal((await send(owner.cookie, { action: 'create-invite', target: key })).status, 400)

  await earlyAccess.save(request('late'))
  const late = await invites.create(requestKey('late@example.test'), new Date())
  await mongo.collection('signupInvites').updateOne({ requestKey: requestKey('late@example.test') }, { $set: { expiresAt: new Date(Date.now() - 1) } })
  const expired = await signUp('late', { [INVITE_HEADER]: late.token })
  assert.equal(expired.status, 403)
  assert.match(expired.message, /expired/)
  assert.equal(Math.round((late.expiresAt.getTime() - Date.now()) / 86_400_000), INVITE_DAYS)
})

test('a first tester goes from the invite form to a finished bakery, and nobody else gets in', async () => {
  const { send, signUp, signIn, session, owner, earlyAccess, store, db, mongo, auth } = await withOwner({ SIGNUP_INVITE_ONLY: 'true' }, true)
  assert.equal((await signIn(owner.email)).status, 200)
  assert.deepEqual(await earlyAccess.list(), [])

  const form = { action: 'invite-person', name: 'Rosa Sample', bakeryName: 'Sample Loaves', email: ' Rosa@Example.test ' }
  for (const bad of [{ name: ' ' }, { bakeryName: '' }, { email: 'nope' }, { name: 'x'.repeat(81) }]) assert.equal((await send(owner.cookie, { ...form, ...bad })).status, 400)
  assert.equal((await send(owner.cookie, { ...form, email: owner.email })).status, 400)
  assert.equal((await auditLog(db, 1)).total, 0)
  const tokenFrom = ({ body }: { body: { link: string } }) => inviteFromHash(new URL(body.link).hash)!
  const replaced = tokenFrom(await send(owner.cookie, form))
  const token = tokenFrom(await send(owner.cookie, form))

  const invites = inviteStore(db)
  // Opening the page tidies up after deleted requests. It must not remove this invite.
  await tidyRollout(earlyAccess, invites)
  const list = async () => (await rolloutRequests(earlyAccess, invites)).map(({ email, bakeryName, status, direct }) => ({ email, bakeryName, status, direct }))
  assert.deepEqual(await list(), [{ email: 'rosa@example.test', bakeryName: 'Sample Loaves', status: 'invited', direct: true }])
  assert.equal((await adminOverview(auth, db, earlyAccess)).requests.total, 0)

  for (const headers of [{}, { [INVITE_HEADER]: replaced }, { [INVITE_HEADER]: 'x'.repeat(43) }] as Record<string, string>[]) {
    const refused = await signUp('stranger', headers)
    assert.equal(refused.status, 403)
    assert.match(refused.message, /invite/)
    assert.doesNotMatch(refused.message, /request early access/)
  }
  // The link isn't tied to the invited email.
  const tester = await signUp('rosa-other-email', { [INVITE_HEADER]: token })
  assert.equal(tester.status, 200)
  const user = (await session(tester.cookie))!.user
  const actor = { userId: user.id, email: user.email, name: user.name }
  assert.equal(await getWorkspaceSnapshot(store, actor), null)
  await completeOnboarding(store, actor, parseOnboardingInput({
    name: 'Sample Loaves', timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: defaultHours(),
    goals: { weeklyOrders: 1, weeklyRevenueCents: 100 }, voiceSample: '', defaultLeadTimeHours: 24, locations: [{ name: 'Main', city: 'Boston', region: 'MA' }],
  }))
  assert.equal((await getWorkspaceSnapshot(store, actor))?.bakery.name, 'Sample Loaves')
  assert.equal((await signIn(tester.email)).status, 200)

  assert.equal((await list())[0].status, 'joined')
  assert.equal((await signUp('second', { [INVITE_HEADER]: token })).status, 403)
  assert.equal((await send(owner.cookie, form)).status, 400)
  assert.doesNotMatch(JSON.stringify(mongo.collection('adminAudit').docs), new RegExp(`${token}|rosa`, 'i'))

  // Removing her details leaves the account alone and doesn't revive the link.
  assert.equal((await send(owner.cookie, { action: 'remove-invite', target: requestKey('rosa@example.test') })).status, 200)
  assert.deepEqual([await list(), mongo.collection('invitedPeople').docs, mongo.collection('signupInvites').docs], [[], [], []])
  assert.ok(await session(tester.cookie))
  assert.equal((await signUp('second', { [INVITE_HEADER]: token })).status, 403)
})

test('an invite for someone who already asked goes with their request, and removing an invite stops its link', async () => {
  const { send, signUp, owner, earlyAccess, db, mongo } = await withOwner({ SIGNUP_INVITE_ONLY: 'true' }, true)
  await earlyAccess.save(request('rosa'))
  const invite = (name: string) => send(owner.cookie, { action: 'invite-person', name, bakeryName: 'Any', email: `${name}@example.test` })
  assert.equal((await invite('rosa')).status, 200)
  assert.equal(mongo.collection('invitedPeople').docs.length, 0)
  assert.equal((await send(owner.cookie, { action: 'remove-invite', target: requestKey('rosa@example.test') })).status, 400)

  const { body } = await invite('sam')
  assert.equal((await send(owner.cookie, { action: 'remove-invite', target: requestKey('sam@example.test') })).status, 200)
  assert.equal((await signUp('sam', { [INVITE_HEADER]: inviteFromHash(new URL(body.link).hash)! })).status, 403)

  // Asking after being invited shows one entry.
  await invite('sam')
  await earlyAccess.save(request('sam'))
  const people = await rolloutRequests(earlyAccess, inviteStore(db))
  assert.deepEqual(people.map(({ name, status, direct }) => [name, status, direct]).sort(), [['rosa', 'invited', false], ['sam', 'invited', false]])
})

test('with invite-only and early access both on, joining the list lets nobody in until the owner invites them', async () => {
  const both = { SIGNUP_INVITE_ONLY: 'true', EARLY_ACCESS_ENABLED: 'true' }
  const { auth, db, env, mongo, earlyAccess, send, signUp, signIn, owner } = await withOwner(both, true)
  const ask = (name: string) => requestEarlyAccess({ env, contact: EARLY_ACCESS_CONTACT, store: async () => earlyAccess, count: async () => {}, afterSavingMs: 0 })(new Request(`${site}/api/early-access`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: site, 'x-forwarded-for': '203.0.113.7' }, body: JSON.stringify(request(name)),
  }))
  const invites = inviteStore(db)
  const open = async () => {
    await tidyRollout(earlyAccess, invites)
    return (await rolloutRequests(earlyAccess, invites)).map(({ email, status, direct }) => [email, status, direct])
  }
  const target = requestKey('rosa@example.test')

  const asked = await ask('rosa')
  assert.ok(asked.ok)
  // Asking twice gets the same answer, so it doesn't say who is on the list.
  const again = await ask('rosa')
  const { message, demoToken } = await asked.json()
  assert.deepEqual([again.status, (await again.json()).message], [asked.status, message])
  const demo = await demoBooking({ env, db: async () => db })(new Request(`${site}/api/demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ask', token: demoToken }),
  }))
  assert.deepEqual(await demo.json(), { asked: true })
  assert.equal((await accountCounts(auth)).total, 1)
  assert.equal(mongo.collection('signupInvites').docs.length, 0)
  const refused = await signUp('rosa')
  assert.equal(refused.status, 403)
  assert.match(refused.message, /request early access on the home page/)
  assert.equal((await signIn(owner.email)).status, 200)
  assert.deepEqual(await open(), [['rosa@example.test', 'new', false]])

  const { body } = await send(owner.cookie, { action: 'create-invite', target })
  assert.equal((await signUp('rosa', { [INVITE_HEADER]: inviteFromHash(new URL(body.link).hash)! })).status, 200)
  assert.deepEqual(await open(), [['rosa@example.test', 'joined', false]])

  // The kill switch closes the form. It doesn't open sign-up, and the refusal stops mentioning the form.
  env.DOUGHFORGE_KILL_SWITCH = 'early-access'
  assert.equal((await ask('late')).status, 503)
  const closed = await signUp('late')
  assert.equal(closed.status, 403)
  assert.doesNotMatch(closed.message, /request early access/)
})

test('someone invited first who then asks is one entry, and deleting their request removes them', async () => {
  const { send, signUp, owner, earlyAccess, db, mongo } = await withOwner({ SIGNUP_INVITE_ONLY: 'true', EARLY_ACCESS_ENABLED: 'true' }, true)
  const invites = inviteStore(db)
  const { body } = await send(owner.cookie, { action: 'invite-person', name: 'Sam', bakeryName: 'Any', email: 'sam@example.test' })
  const link = { [INVITE_HEADER]: inviteFromHash(new URL(body.link).hash)! }
  await earlyAccess.save(request('sam'))
  await tidyRollout(earlyAccess, invites)
  assert.equal(mongo.collection('invitedPeople').docs.length, 0)
  assert.deepEqual((await rolloutRequests(earlyAccess, invites)).map(({ status, direct }) => [status, direct]), [['invited', false]])

  await earlyAccess.remove('sam@example.test')
  await tidyRollout(earlyAccess, invites)
  assert.deepEqual(await rolloutRequests(earlyAccess, invites), [])
  assert.equal((await signUp('sam', link)).status, 403)
})

test('a request from someone who already has an account can’t be given an invite', async () => {
  const { send, owner, earlyAccess, mongo } = await withOwner({ SIGNUP_INVITE_ONLY: 'true' }, true)
  await earlyAccess.save(request('site-owner'))
  const { status, text } = await send(owner.cookie, { action: 'create-invite', target: requestKey(owner.email) })
  assert.equal(status, 400)
  assert.match(text, /already has an account/)
  assert.equal(mongo.collection('signupInvites').docs.length, 0)
})

test('without a working invite, sign-up doesn’t show whether an email has an account', async () => {
  const { auth, send, signUp, owner, env, mongo } = await withOwner({ SIGNUP_INVITE_ONLY: 'true' }, true)
  const invite = async (name: string) => inviteFromHash(new URL((await send(owner.cookie, {
    action: 'invite-person', name, bakeryName: 'Any', email: `${name}@example.test`,
  })).body.link).hash)!
  const expired = await invite('late')
  await mongo.collection('signupInvites').updateOne({ requestKey: requestKey('late@example.test') }, { $set: { expiresAt: new Date(Date.now() - 1) } })
  const used = await invite('rosa')
  assert.equal((await signUp('rosa', { [INVITE_HEADER]: used })).status, 200)

  const ask = async (email: unknown, token?: string, word = password) => {
    const response = await auth.handler(new Request(`${site}/api/auth/sign-up/email`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: site, ...(token && { [INVITE_HEADER]: token }) },
      body: JSON.stringify({ name: 'Any', email, password: word }),
    }))
    return { status: response.status, text: await response.text(), headers: [...response.headers].sort() }
  }
  for (const token of [undefined, 'not-an-invite', 'x'.repeat(43), expired, used]) {
    for (const word of [password, 'short']) {
      const taken = await ask(owner.email, token, word)
      assert.deepEqual(taken, await ask('nobody@example.test', token, word))
      assert.deepEqual([taken.status, JSON.parse(taken.text).code], [403, 'INVITE_REQUIRED'])
      assert.deepEqual(await ask(owner.email.toUpperCase(), token, word), taken)
    }
  }
  assert.equal((await ask({ not: 'an email' })).status, 403)

  // Someone who was invited is told, and can still use the link with another email.
  const good = await invite('sam')
  const told = await ask(owner.email, good)
  assert.equal(told.status, 422)
  assert.match(JSON.parse(told.text).code, /^USER_ALREADY_EXISTS/)
  assert.equal((await signUp('sam', { [INVITE_HEADER]: good })).status, 200)

  env.SIGNUP_INVITE_ONLY = ''
  assert.equal((await ask(owner.email)).status, 422)
  assert.equal((await ask('nobody@example.test')).status, 200)
})

test('sign-up is unchanged while invite-only is off, even if invites can’t be read', async () => {
  for (const value of [undefined, '', 'false', '1', 'yes']) assert.equal(isInviteOnly({ SIGNUP_INVITE_ONLY: value }), false)
  assert.equal(isInviteOnly({ SIGNUP_INVITE_ONLY: 'true' }), true)

  const { signUp, earlyAccess, db, mongo } = await setup()
  assert.equal((await signUp('anyone')).status, 200)
  assert.equal((await signUp('typo', { [INVITE_HEADER]: 'not-an-invite' })).status, 200)
  await earlyAccess.save(request('rosa'))
  const invites = inviteStore(db)
  const { token } = await invites.create(requestKey('rosa@example.test'), new Date())
  assert.equal((await signUp('rosa', { [INVITE_HEADER]: token })).status, 200)
  assert.equal((await rolloutRequests(earlyAccess, invites))[0].status, 'joined')
  mongo.collection('signupInvites').findOneAndUpdate = async () => { throw new Error('database down') }
  assert.equal((await signUp('still-fine', { [INVITE_HEADER]: token })).status, 200)
})

test('declining, reopening and deleting a request each stop its unused link', async () => {
  const { send, signUp, owner, earlyAccess, db, env } = await withOwner()
  env.SIGNUP_INVITE_ONLY = 'true'
  await earlyAccess.save(request('rosa'))
  const target = requestKey('rosa@example.test')
  const invites = inviteStore(db)
  const invite = async () => inviteFromHash(new URL((await send(owner.cookie, { action: 'create-invite', target })).body.link).hash)!
  for (const [action, status] of [['decline-request', 'declined'], ['reopen-request', 'new']]) {
    const token = await invite()
    assert.equal((await send(owner.cookie, { action, target })).status, 200)
    assert.equal((await rolloutRequests(earlyAccess, invites))[0].status, status)
    assert.equal((await signUp('rosa', { [INVITE_HEADER]: token })).status, 403)
  }
  const token = await invite()
  await earlyAccess.remove('rosa@example.test')
  await tidyRollout(earlyAccess, invites)
  assert.deepEqual(await invites.knownKeys(), [])
  assert.equal((await signUp('rosa', { [INVITE_HEADER]: token })).status, 403)
  assert.equal((await send(owner.cookie, { action: 'create-invite', target })).status, 404)
})

test('lists and totals are right, and never carry private details', async () => {
  const { auth, db, mongo, store, owner, signUp, earlyAccess } = await withOwner()
  const baker = await signUp('baker')
  const { bakery } = await bakeryFor(store, baker.id)
  await store.createRequest(order(bakery.id, 'bun', {}))
  await mongo.collection('bakeryConnections').insertOne({
    _id: 'one', bakeryId: bakery.id, provider: 'square', status: 'needs-reconnecting', accountName: 'PRIVATE account', tokens: { sealed: 'PRIVATE token' },
  })
  const month = new Date().toISOString().slice(0, 8)
  for (const [_id, day, bakeryId, costNanos] of [['a', `${month}01`, bakery.id, 8e9], ['b', `${month}01`, 'gone', 1e9], ['c', '2020-01-01', bakery.id, 5e9]]) {
    await mongo.collection('assistantUsage').insertOne({ _id, day, bakeryId, costNanos, calls: 2 })
  }
  await mongo.collection('assistantThreads').insertOne({ _id: 't', bakeryId: bakery.id, items: ['PRIVATE chat'] })
  await earlyAccess.save(request('rosa'))
  await setAccountSuspended(db, baker.id, true)

  const accounts = await listAccounts(auth, db, 'BAKER@', 1)
  assert.deepEqual([accounts.total, accounts.rows[0].bakeries], [1, [{ id: bakery.id, name: 'Little Loaves', role: 'owner' }]])
  assert.ok(accounts.rows[0].lastActive)
  assert.equal((await listAccounts(auth, db, '', 1)).total, 2)
  assert.deepEqual((await listAccounts(auth, db, '', 2)).rows, [])
  assert.equal((await listAccounts(auth, db, 'nobody.*', 1)).total, 0)
  assert.deepEqual(await accountCounts(auth), { total: 2, newThisWeek: 2, activeThisWeek: 2 })

  const list = await listBakeries(auth, db, 'LOAVES', 1)
  assert.deepEqual([list.total, list.rows[0].owners], [1, ['baker@example.test']])
  assert.equal((await listBakeries(auth, db, '.*', 1)).total, 0)
  const detail = await bakeryDetail(auth, db, bakery.id)
  assert.deepEqual([detail.orders, detail.products, detail.connections], [1, 0, [{ name: 'Square', status: 'needs-reconnecting' }]])
  assert.deepEqual([detail.ai.spentUsd, detail.ai.replies, detail.ai.budgetUsd], [8, 2, 10])
  await assert.rejects(bakeryDetail(auth, db, 'missing'), { status: 404 })

  const overview = await adminOverview(auth, db, earlyAccess)
  assert.deepEqual([overview.bakeries.total, overview.accounts.total, overview.requests.new, overview.aiSpentUsd], [1, 2, 1, 9])
  const attention = overview.attention.map(({ text }) => text).join('\n')
  for (const wanted of [/Little Loaves needs to reconnect/, /Little Loaves has used 80%/, /1 early-access request is waiting/, /1 account is suspended/]) assert.match(attention, wanted)

  const everything = JSON.stringify([accounts, list, detail, overview, await auditLog(db, 1)])
  assert.doesNotMatch(everything, /PRIVATE|Robin|617-555|buyer@|token|password/i)
  assert.ok(owner.id)
})

test('page views add up from the database, including older events', async () => {
  const { db, mongo } = await setup()
  const events = mongo.collection('analyticsEvents')
  const today = '2026-05-10'
  const add = (createdAt: string, eventPath: string, extra: Record<string, unknown> = {}) =>
    events.insertOne({ _id: String(events.docs.length), name: 'page_view', path: eventPath, surface: 'doughforge', bakeryId: null, createdAt, ...extra })
  await add('2026-05-08T23:59:59.999Z', '/')
  await add('2026-05-09T00:00:00.000Z', '/', { visit: { referrer: 'google.com', device: 'phone', source: 'news', campaign: 'may' } })
  await add('2026-05-10T23:59:59.999Z', '/studio.html', { visit: { referrer: 'direct', device: 'desktop' } })
  await add('2026-05-10T10:00:00.000Z', '/workspace/shop', { surface: 'workspace', visit: { referrer: 'internal', device: 'desktop' } })
  await add('2026-05-11T00:00:00.000Z', '/')
  await add('2026-05-10T10:00:00.000Z', '/sign-up', { name: 'signup' })
  await add('2026-05-10T10:00:00.000Z', '/api', { name: 'order_completed' })

  const all = parseRange('2026-05-08', today, Date.parse(today))
  const report = pageViewReport((await eventGroups(db, all))!, all)
  assert.equal(report.total, 4)
  assert.deepEqual(report.days, [{ label: '2026-05-08', count: 1 }, { label: '2026-05-09', count: 1 }, { label: '2026-05-10', count: 2 }])
  assert.deepEqual(report.pages[0], { label: '/', count: 2 })
  assert.deepEqual(report.areas.map(({ label }) => label).sort(), ['Bakery workspace', 'Home page', 'Studio'])
  assert.ok(report.referrers.some(({ label, count }) => label === 'Not recorded' && count === 1))
  assert.deepEqual(report.campaigns, [{ label: 'news / – / may', count: 1 }])
  assert.deepEqual(report.devices[0], { label: 'Computer', count: 2 })
  assert.deepEqual(report.funnel.map(({ count }) => count), [2, 0, 0, 1, 0])
  assert.equal(report.studioViews, 1)
})
