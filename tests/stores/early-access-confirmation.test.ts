import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import type { Db } from 'mongodb'
import { requestKey } from '../../lib/admin/invites'
import { demoBooking } from '../../lib/demoBooking/handlers'
import { saveDemoSettings } from '../../lib/demoBooking/settings'
import { ensureDemoIndexes } from '../../lib/demoBooking/store'
import { bookingToken, demoInvitation, manageToken } from '../../lib/demoBooking/tokens'
import { DEFAULT_SETTINGS } from '../../lib/demoBooking/types'
import { welcomeLabel } from '../../lib/earlyAccess/adminList'
import { EARLY_ACCESS_CONTACT } from '../../lib/earlyAccess/contact'
import { requestEarlyAccess } from '../../lib/earlyAccess/handlers'
import { createEarlyAccessStore } from '../../lib/earlyAccess/store'
import type { EarlyAccessStore, Welcome } from '../../lib/earlyAccess/types'
import { unsubscribeLink } from '../../lib/earlyAccess/unsubscribe'
import type { EmailMessage, SendResult } from '../../lib/orderEmail/resend'
import { counted } from '../../lib/siteEmail'
import { FakeMongo } from '../helpers/FakeMongo'

const site = 'https://doughforge.example'
const secret = 'made-up-secret-for-tests-only-000'
const settings: Record<string, string | undefined> = {
  EARLY_ACCESS_ENABLED: 'true', MONGODB_URI: 'mongodb://fake.invalid', MONGODB_DB: 'fake', BETTER_AUTH_SECRET: secret,
  BETTER_AUTH_URL: site, RESEND_API_KEY: 'made-up-key', AUTH_EMAIL_FROM: 'DoughForge <accounts@example.test>',
}
const DAY = 86_400_000
const SENT: SendResult = { state: 'sent', messageId: 'made-up' }
const FAILED: SendResult = { state: 'failed', failure: 'rejected' }

function setup() {
  const mongo = new FakeMongo()
  const env = { ...settings }
  // The start of a day, so a test can move on by hours without starting new daily limits.
  const clock = { now: new Date(Math.floor(Date.now() / DAY) * DAY) }
  const now = () => clock.now
  const list = createEarlyAccessStore(mongo.db, now)
  const emails: EmailMessage[] = []
  const mail: { send: () => Promise<SendResult> } = { send: async () => SENT }
  const sender = () => ({ send: async (message: EmailMessage) => { emails.push(message); return mail.send() } })
  let visitor = 0
  async function join(email: string, { address = `203.0.113.${visitor++ % 250}`, store = list, liveTiming = false, ...details }: {
    address?: string; store?: EarlyAccessStore; liveTiming?: boolean; name?: string; bakeryName?: string
  } = {}) {
    const started = Date.now()
    const response = await requestEarlyAccess({ env, contact: EARLY_ACCESS_CONTACT, store: async () => store, count: async () => {}, sender, ...(liveTiming ? {} : { afterSavingMs: 0 }) })(new Request(`${site}/api/early-access`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': address }, body: JSON.stringify({ email, ...details }),
    }))
    return { status: response.status, headers: [...response.headers], body: await response.json(), took: Date.now() - started }
  }
  const people = () => mongo.collection('earlyAccessRequests').docs
  const welcome = (email: string) => people().find(({ _id }) => _id === email)?.welcome as Welcome | undefined
  const later = (ms: number) => { clock.now = new Date(clock.now.getTime() + ms) }
  const counter = (name: string) => mongo.collection('earlyAccessLimits').docs.find(({ _id }) => String(_id).startsWith(`${name}:`))
  return { mongo, env, clock, now, list, emails, mail, sender, join, people, welcome, later, counter }
}

const linkIn = ({ text }: EmailMessage) => text.split('\n').find(line => line.startsWith('https://'))
const tokenIn = (email: EmailMessage) => linkIn(email)!.split('#token=')[1]

test('joining sends one short confirmation with nothing the visitor typed', async () => {
  const { join, emails, welcome } = setup()
  assert.equal((await join('alex@example.com', { name: 'Mallory Sample', bakeryName: 'Cheap Pills Bakery' })).status, 200)
  assert.equal(emails.length, 1)
  const [email] = emails
  assert.deepEqual([email.to, email.from, email.replyTo, email.subject], [
    'alex@example.com', 'DoughForge <hello@doughforge.com>', 'hello@doughforge.com', 'Thank you for joining DoughForge early access',
  ])
  assert.equal(email.text, [
    'Hello,',
    'Thank you for signing up. You’re on the DoughForge early access list, and we’ll email you when there’s a place for your bakery.',
    'If you’d like to see DoughForge before then, you can book a demo. This link works for 30 days.',
    `Book a demo:\n${linkIn(email)}`,
    'Didn’t ask for this? Reply to this email and we’ll remove you.',
  ].join('\n\n'))
  assert.ok(email.html.includes(`<a href="${linkIn(email)}">Book a demo</a>`))
  assert.match(linkIn(email)!, /^https:\/\/doughforge\.example\/book-a-demo#token=/)
  const held = Buffer.from(tokenIn(email).split('.')[0], 'base64url').toString()
  assert.doesNotMatch(email.text + email.html + email.subject + held, /Mallory|Cheap Pills|alex/i)
  assert.equal(welcome('alex@example.com')?.state, 'sent')
})

test('confirmations come from hello@doughforge.com even without AUTH_EMAIL_FROM', async () => {
  const { join, env, emails } = setup()
  delete env.AUTH_EMAIL_FROM
  await join('alex@example.com')
  assert.deepEqual(emails.map(({ from }) => from), ['DoughForge <hello@doughforge.com>'])
})

test('a repeat isn’t sent again until the first link has expired, even when two arrive at once', async () => {
  const { join, emails, later } = setup()
  await Promise.all([join('alex@example.com'), join('alex@example.com'), join('Alex@Example.com')])
  assert.equal(emails.length, 1)
  later(29 * DAY)
  await join('alex@example.com')
  assert.equal(emails.length, 1)
  later(2 * DAY)
  await join('alex@example.com')
  assert.equal(emails.length, 2)
  assert.notEqual(emails[0].idempotencyKey, emails[1].idempotencyKey)
})

test('someone who joined before confirmations existed gets one when they try again', async () => {
  const { join, emails, people, welcome, now, list } = setup()
  people().push({ _id: 'owner@example.com', name: 'First', bakeryName: '', consent: null, createdAt: now(), expiresAt: new Date(now().getTime() + DAY) })
  assert.equal((await list.list())[0].welcome, null)
  await join('owner@example.com', { name: 'Second' })
  assert.deepEqual(emails.map(({ to }) => to), ['owner@example.com'])
  assert.deepEqual([welcome('owner@example.com')?.state, people()[0].name], ['sent', 'First'])
  await join('owner@example.com')
  assert.equal(emails.length, 1)
})

test('a refused email is tried again next time, and an unconfirmed one after a day', async () => {
  const { join, emails, mail, welcome, later } = setup()
  mail.send = async () => FAILED
  assert.equal((await join('alex@example.com')).status, 200)
  assert.equal(welcome('alex@example.com')?.state, 'failed')
  mail.send = async () => { throw new Error('dropped') }
  assert.equal((await join('alex@example.com')).status, 200)
  assert.deepEqual([welcome('alex@example.com')?.state, emails.length], ['unknown', 2])
  mail.send = async () => SENT
  later(23 * 3_600_000)
  await join('alex@example.com')
  assert.equal(emails.length, 2)
  later(2 * 3_600_000)
  await join('alex@example.com')
  assert.deepEqual([welcome('alex@example.com')?.state, emails.length], ['sent', 3])
})

test('with email off or not set up, people still join and can be sent one later', async () => {
  for (const change of [{ DOUGHFORGE_KILL_SWITCH: 'email' }, { RESEND_API_KEY: '' }, { RESEND_API_KEY: 'not valid' }, { BETTER_AUTH_URL: '' }] as Record<string, string>[]) {
    const { join, env, emails, people, welcome } = setup()
    Object.assign(env, change)
    assert.equal((await join('alex@example.com')).status, 200, JSON.stringify(change))
    assert.deepEqual([people().length, welcome('alex@example.com'), emails.length], [1, undefined, 0])
    Object.assign(env, settings, { DOUGHFORGE_KILL_SWITCH: '' })
    await join('alex@example.com')
    assert.equal(emails.length, 1)
  }
  // Demos have their own switch. Without them there's nothing to link to.
  const { join, env, emails } = setup()
  env.DOUGHFORGE_KILL_SWITCH = 'demo-booking'
  await join('alex@example.com')
  assert.doesNotMatch(emails[0].text + emails[0].html, /demo|https:/)
})

test('a problem with the confirmation never undoes joining or changes the answer', async (t) => {
  const errors = t.mock.method(console, 'error', () => {})
  const { join, list, people, emails } = setup()
  const normal = await join('fine@example.com')
  const broken = { ...list, startWelcome: async () => { throw new Error('offline alex@example.com') } }
  const lost = { ...list, finishWelcome: async () => { throw new Error('offline sam@example.com') } }
  for (const [email, store] of [['alex@example.com', broken], ['sam@example.com', lost]] as const) {
    const reply = await join(email, { store })
    assert.deepEqual([reply.status, reply.body.message], [200, normal.body.message])
  }
  assert.equal(people().length, 3)
  assert.equal(emails.length, 2)
  // It was claimed before sending, so a crash or lost save shows as not confirmed.
  assert.equal((await list.list()).find(({ email }) => email === 'sam@example.com')?.welcome?.state, 'unknown')
  assert.doesNotMatch(JSON.stringify(errors.mock.calls.map(call => call.arguments)), /example\.com/)
})

test('one connection can’t send confirmations to many addresses', async () => {
  const { join, emails, later } = setup()
  for (let index = 0; index < 12; index++) {
    if (index % 5 === 0) later(3_600_000)
    assert.equal((await join(`person${index}@example.com`, { address: '198.51.100.1' })).status, 200)
  }
  assert.equal(emails.length, 10)
  await join('other@example.com')
  assert.equal(emails.length, 11)
})

test('one address isn’t tried more than three times a day, whoever asks', async () => {
  const { join, emails, mail, later, mongo } = setup()
  mail.send = async () => FAILED
  for (let index = 0; index < 6; index++) assert.equal((await join('alex@example.com')).status, 200)
  assert.equal(emails.length, 3)
  assert.doesNotMatch(JSON.stringify(mongo.collection('earlyAccessLimits').docs), /alex|example\.com/)
  later(DAY)
  await join('alex@example.com')
  assert.equal(emails.length, 4)
})

test('confirmations stop at 50 emails of any kind a day, and the rest are left for other emails', async () => {
  const { join, emails, counter, welcome, later, mongo } = setup()
  await join('first@example.com')
  counter('all-email')!.count = 49
  await join('fiftieth@example.com')
  assert.equal((await join('late@example.com')).status, 200)
  assert.deepEqual([emails.map(({ to }) => to), welcome('late@example.com')], [['first@example.com', 'fiftieth@example.com'], undefined])
  // Everything else is counted, but never held back.
  let sends = 0
  const provider = counted(mongo.db, { send: async () => { sends++; return SENT } })
  for (let index = 0; index < 5; index++) assert.deepEqual(await provider.send(emails[0]), SENT)
  assert.equal(sends, 5)
  later(DAY)
  await join('late@example.com')
  assert.equal(emails.length, 3)
})

test('each email adds one to the day’s count, and is still sent if counting fails', async () => {
  const { mongo, now } = setup()
  await counted(mongo.db, { send: async () => SENT }).send({} as EmailMessage)
  const [total] = mongo.collection('earlyAccessLimits').docs
  assert.deepEqual([String(total._id).startsWith('all-email:'), total.count, Number(total.expiresAt) > now().getTime()], [true, 1, true])
  const offline = { collection: () => ({ findOneAndUpdate: async () => { throw new Error('offline') } }) } as unknown as Db
  assert.deepEqual(await counted(offline, { send: async () => SENT }).send({} as EmailMessage), SENT)
})

test('the answer and its timing are the same for a new email and one on the list', async () => {
  const { join, mail, emails } = setup()
  await join('known@example.com')
  mail.send = async () => { await wait(150); return SENT }
  const [fresh, known] = await Promise.all(['new@example.com', 'known@example.com'].map(email => join(email, { liveTiming: true })))
  assert.equal(emails.length, 2)
  assert.deepEqual([known.status, known.headers, known.body.message, Object.keys(known.body)], [fresh.status, fresh.headers, fresh.body.message, Object.keys(fresh.body)])
  assert.ok(Math.min(fresh.took, known.took) >= 2_400, `${fresh.took} ${known.took}`)
  assert.ok(Math.abs(fresh.took - known.took) < 400, `${fresh.took} ${known.took}`)
})

async function invited({ hours = true } = {}) {
  const app = setup()
  await ensureDemoIndexes(app.mongo.db)
  if (hours) await saveDemoSettings(app.mongo.db, { ...DEFAULT_SETTINGS, videoLink: 'https://video.example/doughforge', hours: [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, from: '09:00', to: '17:00' })) })
  await app.join('alex@example.com', { name: 'Alex Sample', bakeryName: 'Sample Street Bakery' })
  const token = tokenIn(app.emails[0])
  const handle = demoBooking({ env: app.env, db: async () => app.mongo.db, sender: app.sender, now: app.now })
  let visitor = 0
  async function call(action: string, use: unknown, details: Record<string, unknown> = {}) {
    const response = await handle(new Request(`${site}/api/demo`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${visitor++}` }, body: JSON.stringify({ action, token: use, timeZone: 'America/Chicago', ...details }),
    }))
    const text = await response.text()
    return { status: response.status, text, body: JSON.parse(text) }
  }
  const demos = () => app.mongo.collection('demos').docs.filter(({ status }) => status === 'booked' || status === 'requested')
  return { ...app, token, call, demos }
}

test('the emailed link books one demo, and shows nothing about the person or other demos', async () => {
  const { token, call, demos, emails, counter } = await invited()
  const open = await call('times', token)
  assert.deepEqual([open.status, Object.keys(open.body)], [200, ['times', 'minutes', 'method']])
  const [start, , , other] = open.body.times
  const reply = await call('book', token, { start })
  assert.equal(reply.status, 200, reply.text)
  assert.deepEqual(demos().map(({ email, name, bakeryName }) => [email, name, bakeryName]), [['alex@example.com', 'Alex Sample', 'Sample Street Bakery']])
  assert.doesNotMatch(open.text + reply.text, /alex|sample/i)
  assert.deepEqual(emails.slice(1).map(({ to }) => to).sort(), ['alex@example.com', 'hello@doughforge.com'])
  assert.equal(counter('all-email')!.count, 3)

  // Whoever opens the link again sees only that the time is gone.
  const again = await call('times', token)
  assert.ok(!again.body.times.includes(start))
  assert.equal((await call('book', token, { start: other })).status, 409)
  assert.equal(demos().length, 1)
})

test('with no hours set, the emailed link asks for a demo', async () => {
  const { token, call, demos } = await invited({ hours: false })
  assert.deepEqual((await call('times', token)).body.times, [])
  for (let time = 0; time < 2; time++) assert.deepEqual((await call('ask', token)).body, { asked: true })
  assert.deepEqual(demos().map(({ status, email }) => [status, email]), [['requested', 'alex@example.com']])
})

test('the emailed link ends after 30 days, or when the person is removed', async () => {
  const { token, call, clock, list, demos } = await invited()
  const start = Date.now()
  clock.now = new Date(start + 30 * DAY - 3_600_000)
  assert.equal((await call('times', token)).status, 200)
  clock.now = new Date(start + 30 * DAY + 3_600_000)
  const late = await call('times', token)
  assert.deepEqual([late.status, late.body.code], [410, 'expired'])
  assert.match(late.body.error, /has expired or doesn’t work\. To book a demo, fill in the early access form again/)

  clock.now = new Date(start)
  await list.remove('alex@example.com')
  for (const action of ['times', 'book', 'ask']) {
    const gone = await call(action, token, { start: new Date(start + 3 * DAY).toISOString() })
    assert.deepEqual([gone.status, gone.text], [late.status, late.text], action)
  }
  assert.equal(demos().length, 0)
})

test('a changed link, or one made for something else, doesn’t book', async () => {
  const { token, call, join, demos } = await invited()
  await join('sam@example.com')
  const [payload, signature] = token.split('.')
  const invitation = JSON.parse(Buffer.from(payload, 'base64url').toString())
  const changed = (change: object) => `${Buffer.from(JSON.stringify({ ...invitation, ...change })).toString('base64url')}.${signature}`
  const forSam = { person: requestKey('sam@example.com'), id: 'made-up' }
  for (const bad of [
    changed({ person: forSam.person }), changed({ until: Date.now() + 365 * DAY }), payload, `${token}x`, manageToken(secret, 'x'),
    unsubscribeLink(site, secret, 'alex@example.com').split('#token=')[1], demoInvitation('another-made-up-secret-0000000000', forSam), demoInvitation(secret, { ...forSam, person: requestKey('nobody@example.com') }),
  ]) assert.equal((await call('times', bad)).status, 410, bad.slice(0, 40))
  // And it can't open a booked demo.
  for (const action of ['view', 'cancel']) assert.equal((await call(action, token)).status, 404)
  assert.equal((await call('times', bookingToken(secret, { email: 'alex@example.com', name: '', bakeryName: '' }))).status, 200)
  assert.equal(demos().length, 0)
})

test('the admin list says whether each confirmation was sent', () => {
  const at = new Date('2027-01-04T12:00:00Z')
  assert.deepEqual([null, ...(['sent', 'failed', 'unknown'] as const).map(state => ({ id: 'x', state, at }))].map(welcomeLabel), [
    'Not sent', 'Sent Jan 4, 2027', 'Not sent. It didn’t go through.', 'Not confirmed. It may not have arrived.',
  ])
})
