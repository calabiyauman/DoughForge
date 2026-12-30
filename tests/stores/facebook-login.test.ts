import assert from 'node:assert/strict'
import test from 'node:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { authGuards } from '@/lib/admin/authGuards'
import { INVITE_HEADER } from '@/lib/admin/inviteLink'
import { inviteStore, requestKey } from '@/lib/admin/invites'
import { FACEBOOK_SCOPES, facebookOAuth } from '@/lib/connections/meta'
import { confirmConnection, holdPendingFacebook, viewConnection } from '@/lib/connections/service'
import { facebookAccountLinking, facebookLoginOptions } from '@/lib/facebookLogin/config'
import { bakeryFor } from '../helpers/assistantFixture'
import { connectionFixture } from '../helpers/connectionFixture'
import { FakeMeta, FB, META_ENV } from '../helpers/FakeMeta'
import { FakeMongo } from '../helpers/FakeMongo'

const site = 'https://bakery.example.test'
const password = 'correct horse battery'

async function withFacebook(flags: Record<string, string> = {}) {
  const mongo = new FakeMongo()
  const env: Record<string, string | undefined> = {
    ...META_ENV, MONGODB_URI: 'mongodb://unused.invalid', MONGODB_DB: 'unused',
    BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-0123456789', ...flags,
  }
  const facebook = facebookLoginOptions(env)
  const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET, baseURL: site,
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true }, rateLimit: { enabled: false },
    ...(facebook && { socialProviders: { facebook } }),
    account: { encryptOAuthTokens: true, accountLinking: facebookAccountLinking },
    onAPIError: { errorURL: `${site}/sign-in` },
    ...authGuards(mongo.db, env),
  })
  const meta = new FakeMeta()
  const real = globalThis.fetch
  globalThis.fetch = meta.send
  const post = (address: string, body: unknown, headers: Record<string, string> = {}) => auth.handler(new Request(`${site}/api/auth${address}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: site, ...headers }, body: JSON.stringify(body),
  }))
  const cookieOf = (response: Response) => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
  async function facebookLogin(extra: Record<string, unknown> = {}) {
    const start = await post('/sign-in/social', {
      provider: 'facebook', callbackURL: `${site}/facebook/continue`, errorCallbackURL: `${site}/sign-in`, disableRedirect: true, ...extra,
    })
    const started = await start.json() as { url?: string }
    const state = started.url ? new URL(started.url).searchParams.get('state') : ''
    const cookies = cookieOf(start)
    const callback = await auth.handler(new Request(`${site}/api/auth/callback/facebook?code=ok&state=${encodeURIComponent(state ?? '')}`, {
      headers: { cookie: cookies },
    }))
    return { start, started, callback, cookie: cookieOf(callback) || cookies, location: callback.headers.get('location') ?? '' }
  }
  async function facebookLink(cookie: string, extra: Record<string, unknown> = {}) {
    const start = await post('/link-social', {
      provider: 'facebook', callbackURL: `${site}/account`, errorCallbackURL: `${site}/account`, disableRedirect: true, ...extra,
    }, { cookie })
    const started = await start.json() as { url?: string }
    const state = started.url ? new URL(started.url).searchParams.get('state') : ''
    const cookies = [cookie, cookieOf(start)].filter(Boolean).join('; ')
    const callback = await auth.handler(new Request(`${site}/api/auth/callback/facebook?code=ok&state=${encodeURIComponent(state ?? '')}`, {
      headers: { cookie: cookies },
    }))
    return { start, started, callback, cookie: cookieOf(callback) || cookies, location: callback.headers.get('location') ?? '' }
  }
  return {
    mongo, env, auth, meta, post, facebookLogin, facebookLink, cookieOf,
    restore: () => { globalThis.fetch = real },
  }
}

test('Facebook Login stays unavailable when the provider is not configured', async () => {
  const setup = await withFacebook({ FACEBOOK_APP_ID: '', FACEBOOK_APP_SECRET: '' })
  try {
    const start = await setup.post('/sign-in/social', { provider: 'facebook', callbackURL: `${site}/facebook/continue`, disableRedirect: true })
    assert.equal(start.status, 404)
  } finally {
    setup.restore()
  }
})

test('invite-only Facebook sign-up needs a working invite', async () => {
  const setup = await withFacebook({ SIGNUP_INVITE_ONLY: 'true' })
  try {
    const blocked = await setup.facebookLogin()
    assert.match(blocked.location, /INVITE_REQUIRED|invite/i)
    assert.equal(await setup.auth.api.getSession({ headers: new Headers({ cookie: blocked.cookie }) }), null)

    const invites = inviteStore(setup.mongo.db)
    const { token } = await invites.invite({ name: 'Pat Baker', email: 'pat@example.test', bakeryName: 'Flour House' })
    const allowed = await setup.facebookLogin({ additionalData: { invite: token } })
    const session = await setup.auth.api.getSession({ headers: new Headers({ cookie: allowed.cookie }) })
    assert.equal(session?.user.email, 'pat@example.test')
    assert.equal((await setup.mongo.db.collection('signupInvites').findOne({ requestKey: requestKey('pat@example.test') }))?.userId, session?.user.id)
  } finally {
    setup.restore()
  }
})

test('a matching verified Facebook email signs into the existing password account', async () => {
  const setup = await withFacebook()
  try {
    const created = await setup.post('/sign-up/email', { name: 'Pat Baker', email: 'pat@example.test', password })
    assert.equal(created.status, 200)
    const createdUser = await created.json() as { user: { id: string } }
    const signed = await setup.facebookLogin()
    assert.doesNotMatch(signed.location, /account_not_linked|error=/)
    const session = await setup.auth.api.getSession({ headers: new Headers({ cookie: signed.cookie }) })
    assert.equal(session?.user.id, createdUser.user.id)
    assert.equal(session?.user.email, 'pat@example.test')
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie: signed.cookie }) })
    assert.deepEqual(accounts.map(account => account.providerId).sort(), ['credential', 'facebook'])
    const passwordSignIn = await setup.post('/sign-in/email', { email: 'pat@example.test', password })
    assert.equal(passwordSignIn.status, 200)
    const still = await setup.auth.api.getSession({ headers: new Headers({ cookie: setup.cookieOf(passwordSignIn) }) })
    assert.equal(still?.user.id, createdUser.user.id)
  } finally {
    setup.restore()
  }
})

test('Connect Facebook Login on the account page attaches a matching Facebook email', async () => {
  const setup = await withFacebook()
  try {
    const created = await setup.post('/sign-up/email', { name: 'Pat Baker', email: 'pat@example.test', password })
    assert.equal(created.status, 200)
    const passwordSignIn = await setup.post('/sign-in/email', { email: 'pat@example.test', password })
    const cookie = setup.cookieOf(passwordSignIn)
    const linked = await setup.facebookLink(cookie)
    assert.doesNotMatch(linked.location, /unable_to_link_account|error=/)
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie }) })
    assert.deepEqual(accounts.map(account => account.providerId).sort(), ['credential', 'facebook'])
  } finally {
    setup.restore()
  }
})

test('an unverified Facebook email does not take over an existing password account', async () => {
  const setup = await withFacebook()
  try {
    setup.meta.emailVerified = false
    const created = await setup.post('/sign-up/email', { name: 'Pat Baker', email: 'pat@example.test', password })
    assert.equal(created.status, 200)
    const blocked = await setup.facebookLogin()
    assert.match(blocked.location, /account_not_linked/)
    assert.equal(await setup.auth.api.getSession({ headers: new Headers({ cookie: blocked.cookie }) }), null)
    const passwordSignIn = await setup.post('/sign-in/email', { email: 'pat@example.test', password })
    const cookie = setup.cookieOf(passwordSignIn)
    const linked = await setup.facebookLink(cookie)
    assert.match(linked.location, /unable_to_link_account/)
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie }) })
    assert.deepEqual(accounts.map(account => account.providerId).sort(), ['credential'])
  } finally {
    setup.restore()
  }
})

test('a different Facebook email does not attach to an existing password account', async () => {
  const setup = await withFacebook({ SIGNUP_INVITE_ONLY: 'true' })
  try {
    setup.meta.email = 'other@example.test'
    const invites = inviteStore(setup.mongo.db)
    const { token } = await invites.invite({ name: 'Pat Baker', email: 'pat@example.test', bakeryName: 'Flour House' })
    const created = await setup.post('/sign-up/email', { name: 'Pat Baker', email: 'pat@example.test', password }, { [INVITE_HEADER]: token })
    assert.equal(created.status, 200)
    const blocked = await setup.facebookLogin()
    assert.match(blocked.location, /INVITE_REQUIRED|invite/i)
    const passwordSignIn = await setup.post('/sign-in/email', { email: 'pat@example.test', password })
    const cookie = setup.cookieOf(passwordSignIn)
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie }) })
    assert.deepEqual(accounts.map(account => account.providerId).sort(), ['credential'])
    const linked = await setup.facebookLink(cookie)
    assert.match(linked.location, /email_does_not_match/)
    const after = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie }) })
    assert.deepEqual(after.map(account => account.providerId).sort(), ['credential'])
  } finally {
    setup.restore()
  }
})

test('invite-only Facebook Login still attaches a matching email to an existing account', async () => {
  const setup = await withFacebook({ SIGNUP_INVITE_ONLY: 'true' })
  try {
    const invites = inviteStore(setup.mongo.db)
    const { token } = await invites.invite({ name: 'Pat Baker', email: 'pat@example.test', bakeryName: 'Flour House' })
    const created = await setup.post('/sign-up/email', { name: 'Pat Baker', email: 'pat@example.test', password }, { [INVITE_HEADER]: token })
    assert.equal(created.status, 200)
    const createdUser = await created.json() as { user: { id: string } }
    const signed = await setup.facebookLogin()
    assert.doesNotMatch(signed.location, /account_not_linked|INVITE_REQUIRED|error=/)
    const session = await setup.auth.api.getSession({ headers: new Headers({ cookie: signed.cookie }) })
    assert.equal(session?.user.id, createdUser.user.id)
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie: signed.cookie }) })
    assert.deepEqual(accounts.map(account => account.providerId).sort(), ['credential', 'facebook'])
  } finally {
    setup.restore()
  }
})

test('declining Page permissions still signs the Facebook user in', async () => {
  const setup = await withFacebook()
  try {
    setup.meta.permissions = ['public_profile', 'email']
    const signed = await setup.facebookLogin()
    const session = await setup.auth.api.getSession({ headers: new Headers({ cookie: signed.cookie }) })
    assert.equal(session?.user.email, 'pat@example.test')
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie: signed.cookie }) })
    const facebookAccount = accounts.find(account => account.providerId === 'facebook')!
    const tokens = await setup.auth.api.getAccessToken({ body: { accountId: facebookAccount.id }, headers: new Headers({ cookie: signed.cookie }) })
    const facebook = facebookOAuth(FB, setup.meta.send)
    const grant = await facebook.fromAccessToken(tokens.accessToken!)
    const scopes = await facebook.grantedScopes(grant.accessToken)
    assert.equal(FACEBOOK_SCOPES.every(scope => scopes.includes(scope)), false)

    const fixture = await connectionFixture()
    fixture.connections.providers.facebook = facebook
    const bakery = await bakeryFor(fixture.workspace, session!.user.id)
    const held = await holdPendingFacebook(fixture.workspace, fixture.connections, bakery.actor, {
      bakeryId: bakery.bakery.id, grant, accountName: 'Pat Baker', scopes, pages: [],
    })
    assert.equal(held, 'failed')
    assert.equal(await fixture.connections.store.get(bakery.bakery.id, 'facebook', 'live'), null)
  } finally {
    setup.restore()
  }
})

test('a Page is not connected until the owner picks one', async () => {
  const setup = await withFacebook()
  try {
    setup.meta.permissions = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts']
    const signed = await setup.facebookLogin()
    const session = await setup.auth.api.getSession({ headers: new Headers({ cookie: signed.cookie }) })
    const accounts = await setup.auth.api.listUserAccounts({ headers: new Headers({ cookie: signed.cookie }) })
    const facebookAccount = accounts.find(account => account.providerId === 'facebook')!
    const tokens = await setup.auth.api.getAccessToken({ body: { accountId: facebookAccount.id }, headers: new Headers({ cookie: signed.cookie }) })
    assert.ok(tokens.accessToken)
    assert.doesNotMatch(JSON.stringify(tokens), /fb-secret/)

    const facebook = facebookOAuth(FB, setup.meta.send)
    const grant = await facebook.fromAccessToken(tokens.accessToken!)
    const scopes = await facebook.grantedScopes(grant.accessToken)
    const pages = (await facebook.managedPages(grant.accessToken)).map(({ id, name, picture }) => ({ id, name, picture }))
    const fixture = await connectionFixture()
    fixture.connections.providers.facebook = facebook
    const bakery = await bakeryFor(fixture.workspace, session!.user.id)
    const actor = { userId: session!.user.id, email: session!.user.email, name: session!.user.name }
    const result = await holdPendingFacebook(fixture.workspace, fixture.connections, actor, {
      bakeryId: bakery.bakery.id, grant, accountName: 'Pat Baker', scopes, pages,
    })
    assert.equal(result, 'confirm')
    const view = await viewConnection(fixture.workspace, fixture.connections, actor, 'facebook', bakery.bakery.id)
    assert.equal(view.state, 'confirm')
    assert.equal(view.page, undefined)
    assert.equal(await fixture.connections.store.get(bakery.bakery.id, 'facebook', 'live'), null)
    assert.doesNotMatch(JSON.stringify(fixture.mongo.collection('bakeryConnections').docs), /fb-long|fb-short|page-token/)

    await confirmConnection(fixture.workspace, fixture.connections, actor, 'facebook', {
      bakeryId: bakery.bakery.id, connectionId: view.pending!.connectionId, pageId: '900',
    })
    assert.equal((await viewConnection(fixture.workspace, fixture.connections, actor, 'facebook', bakery.bakery.id)).page?.id, '900')
  } finally {
    setup.restore()
  }
})
