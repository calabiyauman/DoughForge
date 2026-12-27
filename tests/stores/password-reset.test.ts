import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { betterAuth } from 'better-auth'
import { authGuards } from '@/lib/admin/authGuards'
import { setAccountSuspended } from '@/lib/admin/suspension'
import { resendProvider, type EmailMessage } from '@/lib/orderEmail/resend'
import { passwordResetConfig } from '@/lib/passwordReset/config'
import { composeResetEmail } from '@/lib/passwordReset/email'
import { RESET_LIMITS } from '@/lib/passwordReset/limits'
import { passwordReset } from '@/lib/passwordReset/plugin'
import { RESET_MINUTES, resetLink, resetTokenFromHash } from '@/lib/passwordReset/resetLink'
import { conflictingMemoryAdapter } from '../helpers/conflictingMemoryAdapter'
import { FakeMongo } from '../helpers/FakeMongo'

const site = 'https://doughforge.example.test'
const password = 'correct horse battery'
const next = 'a brand new password'
const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8')
const goodEnv = {
  BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-0123456789', BETTER_AUTH_URL: site, RESEND_API_KEY: 're_fake_send_only', AUTH_EMAIL_FROM: 'DoughForge <accounts@example.test>',
}

type Row = Record<string, unknown>
type Send = { key: string | null; body: { from: string; to: string[]; subject: string; text: string; html: string; reply_to: string } }

// Real Better Auth with its own in-memory adapter, the app's plugin and hooks, and a pretend Resend.
function setup({ env: changes = {}, minimumAnswerMs = 0, shared }: { env?: Record<string, string>; minimumAnswerMs?: number; shared?: { mongo: FakeMongo; memory: Record<string, Row[]> } } = {}) {
  const mongo = shared?.mongo ?? new FakeMongo()
  const memory = shared?.memory ?? { user: [], session: [], account: [], verification: [] }
  const env: Record<string, string | undefined> = { ...goodEnv, ...changes }
  const sends: Send[] = []
  const resend = { answer: async (): Promise<Response> => Response.json({ id: `email-${sends.length}` }) }
  const fakeFetch: typeof fetch = async (input, init) => {
    assert.equal(String(input), 'https://api.resend.com/emails')
    sends.push({ key: new Headers(init?.headers).get('idempotency-key'), body: JSON.parse(String(init?.body)) })
    return resend.answer()
  }
  const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL, database: conflictingMemoryAdapter(memory), logger: { disabled: true }, rateLimit: { enabled: false },
    emailAndPassword: { enabled: true }, ...authGuards(mongo.db, env),
    plugins: [passwordReset({ db: mongo.db, env, provider: key => resendProvider(key, fakeFetch), minimumAnswerMs })],
  })
  async function post(route: string, body: unknown, headers: Record<string, string> = {}, address = site) {
    const response = await auth.handler(new Request(`${address}/api/auth${route}`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: site, 'x-forwarded-for': '203.0.113.7', ...headers }, body: JSON.stringify(body),
    }))
    const text = await response.text()
    return { status: response.status, text, code: text ? JSON.parse(text)?.code : undefined, cookie: response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ') }
  }
  const signUp = (name = 'rosa') => post('/sign-up/email', { name, email: `${name}@example.test`, password })
  const signIn = (word: string, name = 'rosa') => post('/sign-in/email', { email: `${name}@example.test`, password: word })
  const ask = (name = 'rosa', headers: Record<string, string> = {}) => post('/request-password-reset', { email: `${name}@example.test` }, headers)
  const change = (token: string, headers: Record<string, string> = {}, newPassword = next) => post('/reset-password', { token, newPassword }, headers)
  const session = (cookie: string) => auth.api.getSession({ headers: new Headers({ cookie }) })
  function lastToken(): string {
    const link = sends[sends.length - 1].body.text.split('\n').find(line => line.startsWith('http'))
    return resetTokenFromHash(new URL(link!).hash)!
  }
  return { auth, mongo, memory, env, sends, resend, post, signUp, signIn, ask, change, session, lastToken }
}

// Collects what the code logs, so a test can check nothing private is in it.
async function logged(run: () => Promise<void>): Promise<string> {
  const lines: unknown[][] = []
  const saved = console.error
  console.error = (...line: unknown[]) => { lines.push(line) }
  try {
    await run()
  } finally {
    console.error = saved
  }
  return lines.map(line => line.join(' ')).join('\n')
}

test('a forgotten password can be changed with the emailed link', async () => {
  const app = setup()
  await app.signUp()
  assert.equal((await app.ask()).status, 200)
  assert.equal(app.sends.length, 1)
  const { key, body } = app.sends[0]
  assert.deepEqual([body.from, body.to, body.subject], ['DoughForge <accounts@example.test>', ['rosa@example.test'], 'Reset your DoughForge password'])
  assert.match(key!, /^password-reset\/[0-9a-f-]{36}$/)
  const token = app.lastToken()
  assert.ok(body.text.includes(`\n${site}/reset-password#token=${token}\n`))
  assert.ok(body.html.includes(`href="${site}/reset-password#token=${token}"`))
  assert.ok(!key!.includes(token))
  // Early access confirmations stop early to leave room for these, so these have to be counted.
  const counters = app.mongo.collection('earlyAccessLimits').docs
  assert.deepEqual(counters.filter(({ _id }) => String(_id).startsWith('all-email:')).map(({ count }) => count), [1])

  assert.equal((await app.change(token)).status, 200)
  assert.equal((await app.signIn(password)).status, 401)
  assert.equal((await app.signIn(next)).status, 200)
})

test('an unknown email gets the same answer and no email', async () => {
  const app = setup()
  await app.signUp()
  const known = await app.ask('rosa')
  const unknown = await app.ask('nobody')
  assert.deepEqual([unknown.status, unknown.text], [known.status, known.text])
  assert.equal(app.sends.length, 1)
  assert.equal(app.memory.verification.length, 1)
})

test('both answers wait the same least time, so a normal send doesn’t show', async () => {
  const app = setup({ minimumAnswerMs: 400 })
  await app.signUp()
  app.resend.answer = async () => {
    await new Promise(resolve => setTimeout(resolve, 150))
    return Response.json({ id: 'slow' })
  }
  for (const name of ['rosa', 'nobody']) {
    const start = Date.now()
    await app.ask(name)
    const took = Date.now() - start
    assert.ok(took >= 390 && took < 1_500, `${name} took ${took} ms`)
  }
})

test('a link works once, even when used twice at the same moment, and ends the older links', async () => {
  const app = setup()
  await app.signUp()
  await app.ask()
  const older = app.lastToken()
  await app.ask()
  const token = app.lastToken()
  assert.notEqual(older, token)
  const results = await Promise.all([app.change(token), app.change(token, {}, 'another new password')])
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 400])
  for (const used of [token, older, 'x'.repeat(24)]) {
    const refused = await app.change(used, {}, 'one more password')
    assert.deepEqual([refused.status, refused.code], [400, 'INVALID_TOKEN'])
  }
  assert.equal(app.memory.verification.length, 0)
})

test('a link expires within the hour', async () => {
  const app = setup()
  await app.signUp()
  await app.ask()
  const row = app.memory.verification[0]
  const left = (row.expiresAt as Date).getTime() - Date.now()
  assert.ok(RESET_MINUTES <= 60 && left <= RESET_MINUTES * 60_000 && left > (RESET_MINUTES - 1) * 60_000)
  row.expiresAt = new Date(Date.now() - 1)
  const refused = await app.change(app.lastToken())
  assert.deepEqual([refused.status, refused.code], [400, 'INVALID_TOKEN'])
  assert.equal((await app.signIn(password)).status, 200)
})

test('only a hash of the token is stored', async () => {
  const app = setup()
  await app.signUp()
  await app.ask()
  assert.equal(app.memory.verification.length, 1)
  assert.ok(!JSON.stringify([app.memory, app.mongo.collection('passwordResetLimits').docs]).includes(app.lastToken()))
})

test('changing the password signs out every session of that account and nobody else', async () => {
  const app = setup()
  const first = await app.signUp()
  const second = await app.signIn(password)
  const other = await app.signUp('sam')
  assert.ok(await app.session(first.cookie) && await app.session(second.cookie))
  await app.ask()
  const changed = await app.change(app.lastToken(), { cookie: second.cookie })
  assert.equal(changed.status, 200)
  assert.equal(changed.cookie, '')
  assert.equal(await app.session(first.cookie), null)
  assert.equal(await app.session(second.cookie), null)
  assert.ok(await app.session(other.cookie))
})

test('the new password follows the sign-up rules, and a refused one doesn’t use up the link', async () => {
  const app = setup()
  await app.signUp()
  await app.ask()
  const token = app.lastToken()
  for (const [bad, code] of [['short', 'PASSWORD_TOO_SHORT'], ['x'.repeat(129), 'PASSWORD_TOO_LONG']]) {
    assert.equal((await app.change(token, {}, bad)).code, code)
    assert.equal((await app.post('/sign-up/email', { name: 'Sam', email: 'sam@example.test', password: bad })).code, code)
  }
  assert.equal((await app.change(token)).status, 200)
})

test('a suspended account stays blocked after a reset', async () => {
  const app = setup()
  await app.signUp()
  await setAccountSuspended(app.mongo.db, app.memory.user[0].id as string, true)
  const known = await app.ask()
  assert.equal(known.text, (await app.ask('nobody')).text)
  const changed = await app.change(app.lastToken())
  assert.deepEqual([changed.status, changed.cookie], [200, ''])
  const refused = await app.signIn(next)
  assert.deepEqual([refused.status, refused.code], [403, 'ACCOUNT_SUSPENDED'])
  assert.equal(app.memory.session.length, 0)
})

test('requests for one email are limited across servers, whether or not it has an account', async () => {
  const one = setup()
  const two = setup({ shared: one })
  await one.signUp()
  for (const name of ['rosa', 'nobody']) {
    const answers = []
    for (let i = 0; i <= RESET_LIMITS.address; i++) answers.push(await (i % 2 ? one : two).ask(i ? name : name.toUpperCase(), { 'x-forwarded-for': `203.0.113.${i}` }))
    assert.deepEqual(answers.map(({ status }) => status), [...Array(RESET_LIMITS.address).fill(200), 429], name)
  }
  assert.equal(one.sends.length + two.sends.length, RESET_LIMITS.address)
})

test('requests and new passwords from one connection are limited, and no address is stored', async () => {
  const app = setup()
  const { connection, attempt } = RESET_LIMITS
  const asked = await Promise.all(Array.from({ length: connection + 2 }, (_, i) => app.ask(`person-${i}`)))
  assert.deepEqual(asked.map(({ status }) => status).sort(), [...Array(connection).fill(200), 429, 429])
  assert.equal((await app.ask('someone', { 'x-forwarded-for': '198.51.100.9' })).status, 200)
  const tried = await Promise.all(Array.from({ length: attempt + 1 }, () => app.change('x'.repeat(24))))
  assert.deepEqual(tried.map(({ status }) => status).sort(), [...Array(attempt).fill(400), 429])

  const { docs } = app.mongo.collection('passwordResetLimits')
  assert.doesNotMatch(JSON.stringify(docs), /203\.0\.113|198\.51|example\.test|person/)
  for (const doc of docs) assert.ok((doc.expiresAt as Date).getTime() - Date.now() <= 3_600_000)
})

test('if the limits can’t be read, nothing is sent', async () => {
  const app = setup()
  await app.signUp()
  app.mongo.collection('passwordResetLimits').findOneAndUpdate = async () => { throw new Error('database down') }
  const refused = await app.ask().then(({ status }) => status, () => 500)
  assert.equal(refused, 500)
  assert.equal(app.sends.length, 0)
})

test('a provider failure gives the usual answer and logs nothing private', async () => {
  const app = setup()
  await app.signUp()
  await app.signUp('sam')
  const usual = (await app.ask('nobody')).text
  const failures: Array<() => Promise<Response>> = [
    async () => Response.json({ message: 'rosa@example.test' }, { status: 401 }),
    async () => Response.json({}, { status: 422 }),
    async () => Response.json({}, { status: 500 }),
    async () => { throw new TypeError('fetch failed') },
  ]
  const output = await logged(async () => {
    for (const [index, answer] of failures.entries()) {
      app.resend.answer = answer
      const reply = await app.ask(index % 2 ? 'sam' : 'rosa')
      assert.deepEqual([reply.status, reply.text], [200, usual])
    }
  })
  assert.equal(app.sends.length, failures.length)
  assert.equal(output.split('\n').length, failures.length)
  assert.match(output, /settings/)
  assert.doesNotMatch(output, /example\.test|token|reset-password#|re_fake/)
})

test('with a setting missing or the switch off, nothing is sent, stored or changed', async () => {
  const cases: Array<Record<string, string>> = [
    { AUTH_EMAIL_FROM: '' }, { AUTH_EMAIL_FROM: 'not an address' }, { AUTH_EMAIL_FROM: 'A <a@example.test>\r\nBcc: b@example.test' },
    { RESEND_API_KEY: '' }, { RESEND_API_KEY: 're_one two' },
    { DOUGHFORGE_KILL_SWITCH: 'password-reset' }, { DOUGHFORGE_KILL_SWITCH: 'all' },
  ]
  for (const env of cases) {
    const app = setup({ env })
    assert.equal(passwordResetConfig(app.env), null, JSON.stringify(env))
    await app.signUp()
    for (const reply of [await app.ask('rosa'), await app.ask('nobody'), await app.change('x'.repeat(24))]) {
      assert.deepEqual([reply.status, reply.code], [503, 'PASSWORD_RESET_UNAVAILABLE'])
    }
    assert.deepEqual([app.sends.length, app.memory.verification.length], [0, 0])
    assert.equal((await app.signIn(password)).status, 200)
  }
  for (const url of ['', 'doughforge.com', 'http://doughforge.com', 'javascript:alert(1)']) assert.equal(passwordResetConfig({ ...goodEnv, BETTER_AUTH_URL: url }), null, url)
  assert.equal(passwordResetConfig({ ...goodEnv, BETTER_AUTH_URL: 'http://localhost:3000/' })?.origin, 'http://localhost:3000')
  // Order emails have their own switch.
  assert.ok(passwordResetConfig({ ...goodEnv, DOUGHFORGE_KILL_SWITCH: 'email' }))
})

test('turning it off also stops a link that was already sent', async () => {
  const app = setup()
  await app.signUp()
  await app.ask()
  app.env.DOUGHFORGE_KILL_SWITCH = 'password-reset'
  assert.equal((await app.change(app.lastToken())).status, 503)
  assert.equal((await app.signIn(password)).status, 200)
})

test('the link always uses the configured address, whatever the request says', async () => {
  const app = setup()
  await app.signUp()
  const hostile = { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'http', forwarded: 'host=evil.example' }
  await app.post('/request-password-reset', { email: 'rosa@example.test' }, hostile)
  await app.post('/request-password-reset', { email: 'rosa@example.test' }, hostile, 'https://evil.example')
  assert.ok(app.sends.length > 0)
  for (const { body } of app.sends) {
    assert.doesNotMatch(JSON.stringify(body), /evil/)
    assert.ok(body.text.includes(`${site}/reset-password#token=`))
  }
})

test('nobody can point the flow at another site', async () => {
  const app = setup()
  await app.signUp()
  for (const redirectTo of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
    assert.equal((await app.post('/request-password-reset', { email: 'rosa@example.test', redirectTo }, { 'x-forwarded-for': redirectTo })).status, 403, redirectTo)
  }
  assert.equal(app.sends.length, 0)
  // An allowed one is ignored. The refused ones above used up this email's turns.
  app.mongo.collection('passwordResetLimits').docs = []
  await app.post('/request-password-reset', { email: 'rosa@example.test', redirectTo: '/workspace' })
  assert.doesNotMatch(app.sends[0].body.text, /workspace/)

  // Better Auth's own link would put the token in an address, so it's closed.
  for (const callbackURL of ['/reset-password', 'https://evil.example']) {
    const response = await app.auth.handler(new Request(`${site}/api/auth/reset-password/${app.lastToken()}?callbackURL=${encodeURIComponent(callbackURL)}`))
    assert.ok([403, 404].includes(response.status))
    assert.equal(response.headers.get('location'), null)
  }
  assert.equal((await app.change(app.lastToken())).status, 200)
})

test('the email is escaped and has nothing the account holder typed', async () => {
  const email: EmailMessage = composeResetEmail({ from: 'a@example.test', to: 'b@example.test', link: 'https://x.test/?a=1&b="><script>' })
  assert.ok(email.html.includes('https://x.test/?a=1&amp;b=&quot;&gt;&lt;script&gt;'))
  assert.doesNotMatch(email.html, /<script/)

  const app = setup()
  await app.post('/sign-up/email', { name: 'WIN <a href="https://evil.example">', email: 'rosa@example.test', password })
  await app.ask()
  assert.doesNotMatch(JSON.stringify(app.sends[0].body), /WIN|evil/)
})

test('the token stays after the "#" and only a well-formed one is read', () => {
  const link = new URL(resetLink(site, 'abcDEF123456abcDEF123456'))
  assert.deepEqual([link.pathname, link.search, link.hash], ['/reset-password', '', '#token=abcDEF123456abcDEF123456'])
  assert.equal(resetTokenFromHash(link.hash), 'abcDEF123456abcDEF123456')
  for (const bad of ['', '#', '#token=', '#token=short', '#token=has%20spaces%20in%20it%20all', '#other=abcDEF123456abcDEF123456', `#token=${'x'.repeat(200)}`]) assert.equal(resetTokenFromHash(bad), null)
})

test('the pages are private, and the sign-in and sign-up pages point to them', () => {
  for (const page of ['app/forgot-password/page.tsx', 'app/reset-password/page.tsx']) {
    const source = read(page)
    assert.match(source, /robots: \{ index: false, follow: false \}/)
    assert.match(source, /referrer: 'no-referrer'/)
    assert.doesNotMatch(source, /AnalyticsBeacon|page-view/)
  }
  assert.match(read('app/reset-password/ResetPasswordForm.tsx'), /replaceState\(/)
  assert.doesNotMatch(read('app/reset-password/ResetPasswordForm.tsx'), /console\.|localStorage|sessionStorage/)
  assert.match(read('app/sign-in/SignInForm.tsx'), /href="\/forgot-password"/)
  assert.match(read('app/sign-up/SignUpForm.tsx'), /USER_ALREADY_EXISTS/)
  assert.match(read('lib/auth.ts'), /passwordReset\(\{ db \}\)/)
  assert.match(read('.env.example'), /^AUTH_EMAIL_FROM=$/m)
})
