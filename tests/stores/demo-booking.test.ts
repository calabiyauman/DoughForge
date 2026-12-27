import assert from 'node:assert/strict'
import test from 'node:test'
import { GET as health } from '../../app/api/workspace/health/route'
import { demoAdminAction } from '../../lib/demoBooking/admin'
import type { DemoAdminAction } from '../../lib/demoBooking/adminActions'
import { demoBooking } from '../../lib/demoBooking/handlers'
import { parseDemoSettings, saveDemoSettings } from '../../lib/demoBooking/settings'
import { demoStore, ensureDemoIndexes } from '../../lib/demoBooking/store'
import { openTimes } from '../../lib/demoBooking/times'
import { bookingToken, manageToken } from '../../lib/demoBooking/tokens'
import { DEFAULT_SETTINGS, type DemoSettings } from '../../lib/demoBooking/types'
import { showWhen, zonedTime } from '../../lib/demoBooking/when'
import { requestEarlyAccess } from '../../lib/earlyAccess/handlers'
import { createEarlyAccessStore } from '../../lib/earlyAccess/store'
import type { EmailMessage, SendResult } from '../../lib/orderEmail/resend'
import { FakeMongo } from '../helpers/FakeMongo'

const env: Record<string, string | undefined> = {
  EARLY_ACCESS_ENABLED: 'true', MONGODB_URI: 'mongodb://fake.invalid', MONGODB_DB: 'fake', BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000',
  BETTER_AUTH_URL: 'https://doughforge.example', RESEND_API_KEY: 'made-up-key', AUTH_EMAIL_FROM: 'DoughForge <accounts@example.test>',
}
const secret = env.BETTER_AUTH_SECRET!
const NEW_YORK = 'America/New_York'
// Monday, 9 AM in New York.
const NOW = new Date('2027-01-04T14:00:00Z')
const open: DemoSettings = {
  ...DEFAULT_SETTINGS, videoLink: 'https://video.example/doughforge',
  hours: [{ day: 3, from: '10:00', to: '12:00' }],
}
// Wednesday at 10:00, 10:45 and 11:30 in New York.
const [TEN, QUARTER_TO, HALF_PAST] = ['2027-01-06T15:00:00.000Z', '2027-01-06T15:45:00.000Z', '2027-01-06T16:30:00.000Z']

const alex = { email: 'alex@example.com', name: 'Alex Sample', bakeryName: 'Sample Street Bakery' }
const sam = { email: 'sam@example.com', name: 'Sam', bakeryName: '' }

async function setup({ settings = open, flags = {}, send = async () => ({ state: 'sent', messageId: 'made-up' }) }: {
  settings?: DemoSettings | null; flags?: Record<string, string>; send?: (message: EmailMessage) => Promise<SendResult>
} = {}) {
  const mongo = new FakeMongo()
  await ensureDemoIndexes(mongo.db)
  if (settings) await saveDemoSettings(mongo.db, settings)
  const clock = { now: NOW }
  const now = () => clock.now
  const emails: EmailMessage[] = []
  const sender = () => ({ send: async (message: EmailMessage) => { emails.push(message); return send(message) } })
  const all = { ...env, ...flags }
  const handle = demoBooking({ env: all, db: async () => mongo.db, sender, now })
  let visitor = 0
  async function call(action: string, token: unknown, details: Record<string, unknown> = {}, address = `203.0.113.${visitor++ % 250}`) {
    const response = await handle(new Request('https://doughforge.example/api/demo', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': address }, body: JSON.stringify({ action, token, timeZone: 'America/Chicago', ...details }),
    }))
    const text = await response.text()
    return { status: response.status, text, body: JSON.parse(text) }
  }
  const ticket = (person: typeof alex) => bookingToken(secret, person, clock.now.getTime())
  const book = (person: typeof alex, start: string) => call('book', ticket(person), { start })
  const store = demoStore(mongo.db, now)
  const booked = () => mongo.collection('demos').docs.filter(({ status }) => status === 'booked')
  return { mongo, store, call, ticket, book, emails, clock, booked, sender, env: all }
}

const at = (times: Date[]) => times.map(time => time.toISOString())

test('times follow the owner’s hours, length and gap', () => {
  assert.deepEqual(at(openTimes({ ...open, daysAhead: 6 }, [], NOW)), [TEN, QUARTER_TO, HALF_PAST])
  assert.deepEqual(at(openTimes({ ...open, daysAhead: 6, gapMinutes: 0, lengthMinutes: 60 }, [], NOW)), [TEN, '2027-01-06T16:00:00.000Z'])
  assert.equal(openTimes({ ...open, daysAhead: 21 }, [], NOW).length, 9)
  assert.deepEqual(openTimes(DEFAULT_SETTINGS, [], NOW), [])
  // A demo at an odd time also takes the gap around it.
  const odd = { start: new Date('2027-01-06T15:35:00Z'), end: new Date('2027-01-06T16:05:00Z') }
  assert.deepEqual(at(openTimes({ ...open, daysAhead: 6 }, [odd], NOW)), [HALF_PAST])
})

test('notice, how far ahead and days off are respected', () => {
  const week = { ...open, daysAhead: 6 }
  assert.deepEqual(at(openTimes({ ...week, noticeHours: 49 }, [], NOW)), [TEN, QUARTER_TO, HALF_PAST])
  assert.deepEqual(at(openTimes({ ...week, noticeHours: 50 }, [], NOW)), [HALF_PAST])
  assert.deepEqual(openTimes({ ...week, noticeHours: 72 }, [], NOW), [])
  assert.deepEqual(openTimes({ ...week, daysAhead: 1 }, [], NOW), [])
  for (const blocked of [{ from: '2027-01-06', to: '2027-01-06' }, { from: '2027-01-01', to: '2027-01-31' }]) assert.deepEqual(openTimes({ ...week, blocked: [blocked] }, [], NOW), [])
  assert.equal(openTimes({ ...week, blocked: [{ from: '2027-01-05', to: '2027-01-05' }] }, [], NOW).length, 3)
})

test('clock changes keep demos at the owner’s local time, with none repeated or skipped', () => {
  const settings = { ...open, noticeHours: 0, daysAhead: 7, gapMinutes: 0, hours: [{ day: 0, from: '10:00', to: '11:00' }] }
  // Clocks in New York go forward on March 14, 2027 and back on November 7, 2027.
  assert.deepEqual(at(openTimes(settings, [], new Date('2027-03-07T12:00:00Z'))), ['2027-03-07T15:00:00.000Z', '2027-03-07T15:30:00.000Z', '2027-03-14T14:00:00.000Z', '2027-03-14T14:30:00.000Z'])
  assert.deepEqual(at(openTimes(settings, [], new Date('2027-10-31T12:00:00Z'))), ['2027-10-31T14:00:00.000Z', '2027-10-31T14:30:00.000Z', '2027-11-07T15:00:00.000Z', '2027-11-07T15:30:00.000Z'])

  const night = { ...settings, hours: [{ day: 0, from: '01:00', to: '04:00' }] }
  for (const [now, hours] of [['2027-03-13T12:00:00Z', 2], ['2027-11-06T12:00:00Z', 4]] as const) {
    const times = openTimes({ ...night, daysAhead: 1 }, [], new Date(now)).map(Number)
    assert.equal(times.length, hours * 2)
    assert.ok(times.every((time, index) => index === 0 || time - times[index - 1] === 1_800_000))
  }
  assert.deepEqual(zonedTime('2027-03-14', '02:30', NEW_YORK), { at: Date.parse('2027-03-14T07:30:00Z'), skipped: true })
  assert.deepEqual(zonedTime('2027-11-07', '01:30', NEW_YORK), { at: Date.parse('2027-11-07T05:30:00Z'), skipped: false })
  assert.match(showWhen('2027-11-07T05:30:00Z', NEW_YORK), /Sunday, November 7, 2027 at 1:30\sAM EDT/)
  assert.match(showWhen('2027-11-07T06:30:00Z', NEW_YORK), /1:30\sAM EST/)
})

test('settings are checked, and start with no hours', () => {
  assert.deepEqual(DEFAULT_SETTINGS.hours, [])
  assert.deepEqual([DEFAULT_SETTINGS.timeZone, DEFAULT_SETTINGS.lengthMinutes, DEFAULT_SETTINGS.noticeHours, DEFAULT_SETTINGS.daysAhead], [NEW_YORK, 30, 24, 21])
  assert.deepEqual(parseDemoSettings(DEFAULT_SETTINGS), DEFAULT_SETTINGS)
  assert.deepEqual(parseDemoSettings(open), open)
  const hour = (from: string, to: string) => ({ day: 1, from, to })
  for (const change of [
    { timeZone: 'Mars/Base' }, { hours: [hour('10:00', '09:00')] }, { hours: [hour('', '09:00')] }, { hours: [hour('24:00', '25:00')] }, { hours: [hour('09:00', '11:00'), hour('10:00', '12:00')] },
    { hours: [{ ...hour('09:00', '11:00'), day: 7 }] }, { lengthMinutes: 0 }, { lengthMinutes: 30.5 }, { noticeHours: -1 }, { daysAhead: 365 }, { gapMinutes: '15' },
    { blocked: [{ from: '2027-02-31', to: '2027-03-01' }] }, { blocked: [{ from: '2027-03-02', to: '2027-03-01' }] }, { method: 'fax' }, { videoLink: 'javascript:alert(1)' }, { videoLink: '' },
  ]) assert.throws(() => parseDemoSettings({ ...open, ...change }), JSON.stringify(change))
  assert.equal(parseDemoSettings({ ...open, method: 'phone', videoLink: '' }).method, 'phone')
})

test('books a time, emails both people, and gives the visitor a calendar file and link', async () => {
  const { call, ticket, booked, emails } = await setup()
  const token = ticket(alex)
  assert.deepEqual((await call('times', token)).body.times.slice(0, 3), [TEN, QUARTER_TO, HALF_PAST])
  const reply = await call('book', token, { start: TEN })
  assert.equal(reply.status, 200, reply.text)
  assert.deepEqual(reply.body.demo, { status: 'booked', start: TEN, minutes: 30, method: 'video', videoLink: 'https://video.example/doughforge', open: true })
  assert.equal(reply.body.emailed, true)
  assert.match(reply.body.calendar, /DTSTART:20270106T150000Z\r\nDTEND:20270106T153000Z\r\n/)
  assert.ok(reply.body.calendar.split('\r\n').every((line: string) => Buffer.byteLength(line) <= 75))

  const [toVisitor, toOwner] = ['alex@example.com', 'hello@doughforge.com'].map(to => emails.find(email => email.to === to)!)
  assert.equal(emails.length, 2)
  assert.ok(emails.every(({ replyTo }) => replyTo === 'hello@doughforge.com'))
  assert.match(toVisitor.text, /Wednesday, January 6, 2027 at 9:00\sAM CST/)
  assert.match(toVisitor.text, new RegExp(`https://doughforge\\.example/your-demo#token=${reply.body.manageToken.replace('.', '\\.')}`))
  assert.equal(Buffer.from(toVisitor.attachments![0].content, 'base64').toString(), reply.body.calendar)
  // Whoever filled in the form typed these, and there's no marketing in a booking email.
  assert.doesNotMatch(toVisitor.text + toVisitor.html + toVisitor.subject, /Alex|Sample Street|offer|news|early access/i)
  assert.match(toOwner.text, /10:00\sAM EST[^]*Alex Sample[^]*Sample Street Bakery[^]*alex@example\.com/)
  assert.deepEqual([booked()[0].visitorEmail, booked()[0].ownerEmail], ['sent', 'sent'])

  // The same form again gives the same demo and no more emails.
  assert.deepEqual((await call('book', token, { start: TEN })).body, reply.body)
  assert.equal(emails.length, 2)
  assert.equal((await call('book', token, { start: HALF_PAST })).status, 409)
  assert.equal(booked().length, 1)
})

test('two people choosing the same time at once: one gets it', async () => {
  for (let round = 0; round < 5; round++) {
    const { book, booked } = await setup()
    const people = Array.from({ length: 8 }, (_, index) => ({ ...sam, email: `person${index}@example.com` }))
    const replies = await Promise.all(people.map(person => book(person, TEN)))
    assert.equal(replies.filter(({ status }) => status === 200).length, 1)
    assert.ok(replies.every(({ status, body }) => status === 200 || body.code === 'time_taken'))
    assert.equal(booked().length, 1)
  }
})

test('demos that only partly overlap can’t both be booked, and different times can', async () => {
  const { store, booked, book } = await setup()
  const [one, two] = await Promise.all([book(alex, TEN), book(sam, HALF_PAST)])
  assert.deepEqual([one.status, two.status], [200, 200])
  const waiting = await Promise.all(['a', 'b'].map(id => store.request(id, { ...sam, email: `${id}@example.com` }, { phone: '', timeZone: NEW_YORK })))
  const results = await Promise.allSettled([store.setTime(waiting[0]!._id, new Date('2027-01-07T15:00:00Z')), store.setTime(waiting[1]!._id, new Date('2027-01-07T15:10:00Z'))])
  assert.deepEqual(results.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
  assert.equal(booked().length, 3)
})

test('the server checks the time again', async () => {
  const { book, call, ticket, booked, mongo } = await setup()
  for (const start of ['2027-01-06T15:05:00.000Z', '2027-01-07T15:00:00.000Z', '2027-06-02T14:00:00.000Z', '2026-12-30T15:00:00.000Z']) assert.equal((await book(alex, start)).status, 409, start)
  assert.equal((await call('book', ticket(alex), { start: 'soon' })).status, 400)
  await saveDemoSettings(mongo.db, { ...open, blocked: [{ from: '2027-01-06', to: '2027-01-06' }] })
  assert.equal((await book(alex, TEN)).status, 409)
  assert.equal(booked().length, 0)
})

test('booking needs a fresh token from the form that nobody has changed', async () => {
  const { call, ticket, clock, booked } = await setup()
  const token = ticket(alex)
  const [payload, signature] = token.split('.')
  const forged = Buffer.from(Buffer.from(payload, 'base64url').toString().replace('alex@', 'sam@')).toString('base64url')
  for (const bad of [undefined, '', 'x.y', `${forged}.${signature}`, `${payload}.${signature.slice(1)}`, manageToken(secret, 'x'), bookingToken('another-made-up-secret-0000000000', alex, NOW.getTime())]) {
    for (const action of ['times', 'book', 'ask']) assert.equal((await call(action, bad, { start: TEN })).status, 410, action)
  }
  clock.now = new Date(NOW.getTime() + 59 * 60_000)
  assert.equal((await call('times', token)).status, 200)
  clock.now = new Date(NOW.getTime() + 60 * 60_000)
  const late = await call('book', token, { start: TEN })
  assert.equal(late.status, 410)
  assert.match(late.body.error, /you’ll keep your place/)
  assert.equal(booked().length, 0)
})

test('the visitor’s link moves and cancels the demo, which frees the time', async () => {
  const { book, call, booked, emails, clock } = await setup()
  const { manageToken: mine } = (await book(alex, TEN)).body
  assert.equal((await book(sam, TEN)).status, 409)
  // Looking changes nothing.
  assert.equal((await call('view', mine)).body.demo.start, TEN)
  assert.equal(booked().length, 1)
  // Their own time isn't in the way of moving.
  assert.ok((await call('other-times', mine)).body.times.includes(TEN))

  const moved = await call('move', mine, { start: HALF_PAST })
  assert.equal(moved.body.demo.start, HALF_PAST)
  assert.match(moved.body.calendar, /SEQUENCE:1\r\n/)
  assert.equal((await book(sam, TEN)).status, 200)
  assert.equal((await call('move', mine, { start: TEN })).status, 409)

  const cancelled = await call('cancel', mine)
  assert.deepEqual([cancelled.body.demo.status, cancelled.body.demo.open], ['cancelled', false])
  assert.equal((await book({ ...sam, email: 'third@example.com' }, HALF_PAST)).status, 200)
  for (const action of ['cancel', 'move']) assert.equal((await call(action, mine, { start: QUARTER_TO })).status, 404)
  assert.deepEqual(emails.filter(({ to }) => to === 'alex@example.com').map(({ subject }) => subject.split(':')[0]), ['Your DoughForge demo', 'Your DoughForge demo moved', 'Your DoughForge demo is cancelled'])
  assert.equal(new Set(emails.map(({ idempotencyKey }) => idempotencyKey)).size, emails.length)

  // Nothing can be changed once it has started.
  const { manageToken: theirs } = (await book({ ...sam, email: 'fourth@example.com' }, '2027-01-13T15:00:00.000Z')).body
  clock.now = new Date('2027-01-13T15:01:00Z')
  assert.equal((await call('view', theirs)).body.demo.open, false)
  assert.equal((await call('cancel', theirs)).status, 404)
})

test('manage links can’t be guessed, and one made for something else doesn’t work', async () => {
  const { book, call, ticket, booked } = await setup()
  const { manageToken: mine } = (await book(alex, TEN)).body
  const id = String(booked()[0]._id)
  for (const bad of [undefined, id, `${mine}x`, mine.replace(/^./, 'A'), ticket(alex), manageToken('another-made-up-secret-0000000000', id), manageToken(secret, 'missing')]) {
    assert.equal((await call('view', bad)).status, 404, String(bad).slice(0, 30))
    assert.equal((await call('cancel', bad)).status, 404)
  }
  assert.equal(booked().length, 1)
  // Neither name, email nor phone is shown to whoever holds the link.
  assert.doesNotMatch((await call('view', mine)).text, /alex|sample/i)
})

test('with no hours or no free times, a visitor can ask for a demo once', async () => {
  for (const settings of [null, { ...open, noticeHours: 336, daysAhead: 7 }]) {
    const { call, ticket, mongo, emails, store } = await setup({ settings })
    const token = ticket(alex)
    assert.deepEqual((await call('times', token)).body.times, [])
    assert.equal((await call('book', token, { start: TEN })).status, 409)
    const first = await call('ask', token)
    const again = await call('ask', ticket(alex))
    assert.deepEqual([again.status, again.text], [first.status, first.text])
    assert.deepEqual((await store.list()).map(({ status, start, email }) => [status, start, email]), [['requested', null, 'alex@example.com']])
    // Only the owner hears about it. The page tells the visitor.
    assert.deepEqual(emails.map(({ to }) => to), ['hello@doughforge.com'])
    assert.equal(mongo.collection('demos').docs.length, 1)
  }
})

test('someone who asked first can still pick a time once hours open', async () => {
  const { call, ticket, mongo, booked } = await setup({ settings: null })
  const token = ticket(alex)
  await call('ask', token)
  await saveDemoSettings(mongo.db, open)
  const reply = await call('book', token, { start: TEN })
  assert.equal(reply.body.demo.videoLink, open.videoLink)
  assert.equal(booked().length, 1)
  assert.equal(mongo.collection('demos').docs.length, 1)
})

test('phone demos need a number, and video demos never keep one', async () => {
  const phone = await setup({ settings: { ...open, method: 'phone', videoLink: '' } })
  for (const bad of ['', '12', 'call me maybe', '(((((((((']) assert.equal((await phone.call('book', phone.ticket(alex), { start: TEN, phone: bad })).status, 400, bad)
  const reply = await phone.call('book', phone.ticket(alex), { start: TEN, phone: ' (555) 010-0123 ' })
  assert.equal(phone.booked()[0].phone, '(555) 010-0123')
  assert.doesNotMatch(reply.text, /010-0123/)
  const video = await setup()
  await video.call('book', video.ticket(alex), { start: TEN, phone: '555 010 0123' })
  assert.equal(video.booked()[0].phone, '')
})

test('nothing in a reply shows that an email is on the list or has a demo', async () => {
  const { mongo, call, emails, clock, sender } = await setup()
  const list = createEarlyAccessStore(mongo.db)
  const join = async (email: string, name: string, address: string) => (await requestEarlyAccess({ env, contact: { operatorName: 'DoughForge', contactEmail: 'hello@doughforge.com' }, store: async () => list, count: async () => {}, sender, afterSavingMs: 0 })(
    new Request('https://doughforge.example/api/early-access', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': address }, body: JSON.stringify({ email, name }),
    }))).json()
  clock.now = new Date()
  await saveDemoSettings(mongo.db, { ...open, hours: [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, from: '09:00', to: '17:00' })) })

  const first = await join('alex@example.com', 'Alex Sample', '203.0.113.1')
  const { times } = (await call('times', first.demoToken)).body
  await call('book', first.demoToken, { start: times[0] })

  // A stranger uses Alex's email, and another uses a new one.
  const [stranger, fresh] = [await join('alex@example.com', 'Mallory', '203.0.113.2'), await join('new@example.com', 'Mallory', '203.0.113.3')]
  assert.equal(stranger.message, fresh.message)
  const [seen, normal] = [await call('times', stranger.demoToken), await call('times', fresh.demoToken)]
  assert.equal(seen.text, normal.text)
  const [one, two] = [await call('book', stranger.demoToken, { start: times[3] }), await call('book', fresh.demoToken, { start: times[6] })]
  assert.deepEqual([one.status, Object.keys(one.body), one.body.emailed], [two.status, Object.keys(two.body), two.body.emailed])
  assert.doesNotMatch(seen.text + one.text, /Alex|Sample/i)
  assert.ok(!one.text.includes(times[0]))
  // No one but the owner is told what was typed.
  assert.doesNotMatch(emails.filter(({ to }) => to === 'alex@example.com').map(({ text }) => text).join(), /Mallory/)
})

test('limits demos for each email and tries from each connection, in words that prove nothing', async () => {
  const { book, call, ticket, booked } = await setup()
  assert.deepEqual([(await book(alex, TEN)).status, (await book(alex, HALF_PAST)).status], [200, 200])
  const third = await book(alex, '2027-01-13T15:00:00.000Z')
  assert.equal(third.status, 429)
  assert.equal(booked().length, 2)
  // Someone who only tried too often is told the same thing.
  let tries
  for (let index = 0; index < 6; index++) tries = await book(sam, '2027-01-07T00:00:00.000Z')
  assert.deepEqual([tries!.status, tries!.text], [third.status, third.text])

  const statuses: number[] = []
  for (let index = 0; index < 11; index++) statuses.push((await call('ask', ticket({ ...sam, email: `p${index}@example.com` }), {}, '198.51.100.1')).status)
  assert.deepEqual(statuses, [...Array(10).fill(200), 429])
})

test('the demo is saved and the page is honest when email fails or is off', async () => {
  const refuse = async (): Promise<SendResult> => ({ state: 'failed', failure: 'rejected' })
  const drop = async (): Promise<SendResult> => { throw new Error('dropped') }
  const cases: [string, NonNullable<Parameters<typeof setup>[0]>][] = [
    ['failed', { send: refuse }], ['unknown', { send: drop }], ['off', { flags: { DOUGHFORGE_KILL_SWITCH: 'email' } }], ['off', { flags: { AUTH_EMAIL_FROM: '' } }],
  ]
  for (const [state, options] of cases) {
    const { book, booked, emails } = await setup(options)
    const reply = await book(alex, TEN)
    assert.deepEqual([reply.status, reply.body.emailed, reply.body.demo.status], [200, false, 'booked'])
    assert.ok(reply.body.manageToken)
    assert.deepEqual([booked()[0].visitorEmail, booked()[0].ownerEmail], [state, state])
    if (state === 'off') assert.equal(emails.length, 0)
  }
})

test('closing the form or switching demos off stops booking, but a closed form still lets people cancel', async () => {
  const { book, mongo } = await setup()
  const { manageToken: mine } = (await book(alex, TEN)).body
  const request = (token: string, action: string) => new Request('https://doughforge.example/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, token }) })
  const ticket = bookingToken(secret, sam, NOW.getTime())
  const under = (flags: Record<string, string>) => demoBooking({ env: { ...env, AUTH_EMAIL_FROM: '', ...flags }, db: async () => mongo.db, now: () => NOW })
  assert.equal((await under({ DOUGHFORGE_KILL_SWITCH: 'demo-booking' })(request(ticket, 'times'))).status, 503)
  assert.equal((await under({ DOUGHFORGE_KILL_SWITCH: 'demo-booking' })(request(mine, 'cancel'))).status, 503)
  assert.equal((await under({ EARLY_ACCESS_ENABLED: '' })(request(ticket, 'times'))).status, 503)
  assert.equal((await under({ EARLY_ACCESS_ENABLED: '' })(request(mine, 'cancel'))).status, 200)
})

test('the owner sets a time, moves, cancels, closes and marks demos', async () => {
  const app = await setup()
  const store = demoStore(app.mongo.db)
  const act = (action: DemoAdminAction, id: string, body = {}) => demoAdminAction(action, id, body, { db: app.mongo.db, env: app.env, record: change => change(), sender: app.sender })
  const details = { phone: '', timeZone: 'America/Los_Angeles' }
  await store.request('one', alex, details)
  await store.request('two', sam, details)
  const next = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10)

  // Any time is fine, even outside the hours, as long as it doesn't overlap.
  assert.match((await act('set-demo-time', 'one', { date: next, time: '20:10' })).message, /We emailed them/)
  assert.equal((await store.find('one'))!.start!.getTime(), zonedTime(next, '20:10', NEW_YORK).at)
  assert.deepEqual(app.emails.map(({ to, subject }) => [to, subject.split(':')[0]]), [['alex@example.com', 'Your DoughForge demo']])
  await assert.rejects(act('set-demo-time', 'two', { date: next, time: '20:20' }), /overlaps/)
  await assert.rejects(act('set-demo-time', 'two', { date: '2020-01-01', time: '10:00' }), /passed/)
  await assert.rejects(act('set-demo-time', 'two', { date: next, time: '' }), /date and a time/)
  await act('set-demo-time', 'one', { date: next, time: '20:15' })
  assert.match(app.emails[1].subject, /moved/)

  await assert.rejects(act('finish-demo', 'one', { outcome: 'done' }), /changed or no longer/)
  await act('note-demo', 'one', { note: ' Wants help with wholesale ' })
  assert.equal((await store.find('one'))!.note, 'Wants help with wholesale')
  assert.doesNotMatch((await app.call('view', manageToken(secret, 'one'))).text, /wholesale/)
  await assert.rejects(store.forget('alex@example.com'), /coming up/)
  await act('cancel-demo', 'one')
  assert.match(app.emails[2].subject, /cancelled/)
  assert.equal((await act('cancel-demo', 'two')).message, 'Closed. No email was sent.')
  assert.equal(app.emails.length, 3)

  const past = app.mongo.collection('demos').docs.find(({ _id }) => _id === 'one')!
  Object.assign(past, { status: 'booked', start: new Date(Date.now() - 7_200_000), end: new Date(Date.now() - 3_600_000) })
  await act('finish-demo', 'one', { outcome: 'no-show' })
  await act('finish-demo', 'one', { outcome: 'done' })
  assert.equal((await store.find('one'))!.status, 'done')

  // Removing someone leaves no details, even in the record that keeps the order of bookings.
  await store.forget('alex@example.com')
  assert.doesNotMatch(JSON.stringify(app.mongo.collection('demos').docs), /alex|Sample|wholesale/i)
  assert.ok((await store.list()).every(({ email }) => email === 'sam@example.com'))
})

test('the health check answers clearly when the database can’t be reached', async () => {
  const saved = { ...process.env }
  // Nothing listens on this port.
  Object.assign(process.env, { MONGODB_URI: 'mongodb://127.0.0.1:1', MONGODB_DB: 'unused', BETTER_AUTH_SECRET: secret })
  const started = Date.now()
  try {
    const response = await health()
    const body = await response.json()
    assert.deepEqual([response.status, body.ok, body.mongo], [503, false, 'error'])
    assert.ok(Date.now() - started < 9_000)
  } finally {
    await globalThis.doughforgeMongoClient?.close()
    globalThis.doughforgeMongoClient = undefined
    for (const name of ['MONGODB_URI', 'MONGODB_DB', 'BETTER_AUTH_SECRET']) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  }
})
