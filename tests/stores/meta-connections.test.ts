import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { setRole } from '../helpers/assistantFixture'
import { connectionFixture, DAY } from '../helpers/connectionFixture'
import { FakeWeb } from '../helpers/FakeWeb'
import { ensureImportLimitIndexes, mongoImportLimits } from '@/lib/business-settings/importLimits'
import { importProfile } from '@/lib/business-settings/importProfile'
import { fillEmpty, storeOnConnect } from '@/lib/business-settings/metaDetails'
import { facebookListing } from '@/lib/business-settings/providerListings'
import type { BusinessSettings, SettingsStore } from '@/lib/business-settings/store'
import { facebookOAuth, GRAPH_VERSION, instagramOAuth, metaConfig, parseMeta, signedMetaUser, type MetaId } from '@/lib/connections/meta'
import { reconnectNotices, reconnectOf } from '@/lib/connections/reconnect'
import {
  confirmConnection, disconnect, finishConnection, removeMetaAccount, renewDueConnections, startConnection, viewConnection,
} from '@/lib/connections/service'
import { ProviderError } from '@/lib/connections/types'
import { WorkspaceForbiddenError } from '@/lib/workspace/errors'

const ENV = {
  BETTER_AUTH_URL: 'https://bakery.example.test',
  FACEBOOK_APP_ID: '1111', FACEBOOK_APP_SECRET: 'fb-secret',
  INSTAGRAM_APP_ID: '2222', INSTAGRAM_APP_SECRET: 'ig-secret',
}
const FB = metaConfig('facebook', ENV)!
const IG = metaConfig('instagram', ENV)!
const IG_ID = '17841405793187219'

class FakeMeta {
  calls: { method: string; path: string; params: URLSearchParams }[] = []
  permissions = ['pages_show_list', 'pages_read_engagement']
  igPermissions: unknown = ['instagram_business_basic']
  pages: Record<string, unknown>[] = [{ id: '900', name: 'Flour House', access_token: 'page-token' }]
  valid = true
  fail: { status: number; code: number } | null = null
  noBio = false

  send = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    const params = method === 'POST' ? new URLSearchParams(String(init?.body)) : url.searchParams
    const path = `${url.host}${url.pathname.replace(`/${GRAPH_VERSION}`, '')}`
    this.calls.push({ method, path, params })
    if (this.fail) return Response.json({ error: { code: this.fail.code, message: 'secret detail' } }, { status: this.fail.status })
    const reply = (body: unknown) => Response.json(body)
    switch (path) {
      case 'graph.facebook.com/oauth/access_token':
        return params.get('grant_type') ? reply({ access_token: 'fb-long', expires_in: 60 * 86400 }) : reply({ access_token: 'fb-short' })
      case 'graph.facebook.com/debug_token':
        return reply({ data: { is_valid: this.valid, app_id: '1111', user_id: '500', expires_at: Math.floor((Date.now() + 50 * DAY) / 1000) } })
      case 'graph.facebook.com/me': return reply({ id: '500', name: 'Pat Baker' })
      case 'graph.facebook.com/me/accounts': return reply({ data: this.pages })
      case 'graph.facebook.com/me/permissions': return reply({ data: this.permissions.map(permission => ({ permission, status: 'granted' })) })
      case 'graph.facebook.com/500/permissions': return reply({ success: true })
      case 'graph.facebook.com/900':
        return params.get('fields')?.startsWith('instagram')
          ? reply({ instagram_business_account: { id: '7', username: 'flourhouse' } })
          : reply({ id: '900', name: 'Flour House', about: 'Small-batch bread', phone: '+16175550142', link: 'https://www.facebook.com/flourhouse', access_token: 'page-token' })
      case 'api.instagram.com/oauth/access_token':
        return new Response(`{"data":[{"access_token":"ig-short","user_id":${IG_ID},"permissions":${JSON.stringify(this.igPermissions)}}]}`)
      case 'graph.instagram.com/access_token': return reply({ access_token: 'ig-long', expires_in: 60 * 86400 })
      case 'graph.instagram.com/refresh_access_token': return reply({ access_token: 'ig-renewed', expires_in: 60 * 86400 })
      case 'graph.instagram.com/me':
        if (this.noBio && params.get('fields')?.includes('biography')) return Response.json({ error: { code: 100 } }, { status: 400 })
        return new Response(`{"id":${IG_ID},"username":"flourhouse","name":"Flour House","biography":"Bread daily","website":"http://flourhouse.com"}`)
      default: return Response.json({ error: { code: 100 } }, { status: 400 })
    }
  }) as typeof fetch
}

async function setUp() {
  const fixture = await connectionFixture()
  const meta = new FakeMeta()
  fixture.connections.providers.facebook = facebookOAuth(FB, meta.send)
  fixture.connections.providers.instagram = instagramOAuth(IG, meta.send)
  const bakery = await fixture.open()
  const { workspace, connections } = fixture
  const { bakeryId, actor, signedIn } = bakery
  const start = async (provider: MetaId) => new URL(await startConnection(workspace, connections, signedIn, provider, { bakeryId, consent: true })).searchParams.get('state')!
  const finish = (provider: MetaId, state: string, error = '') => finishConnection(workspace, connections, signedIn, provider, { state, code: 'code', error })
  const view = (provider: MetaId) => viewConnection(workspace, connections, actor, provider, bakeryId)
  const connect = async (provider: MetaId) => {
    assert.equal(await finish(provider, await start(provider)), 'confirm')
    await confirmConnection(workspace, connections, actor, provider, { bakeryId, connectionId: (await view(provider)).pending!.connectionId })
  }
  await ensureImportLimitIndexes(fixture.mongo.db)
  await workspace['db'].collection('bakeries').updateOne({ id: bakeryId }, { $set: { onboardingComplete: true } })
  const services = { store: workspace, limits: mongoImportLimits(fixture.mongo.db), network: new FakeWeb().network, connections: async () => connections }
  const run = (source: MetaId) => importProfile(services, actor, { bakeryId, source })
  return { ...fixture, meta, bakery, start, finish, view, connect, run }
}

const byKey = (found: Array<{ key: string; value: string }>) => Object.fromEntries(found.map(({ key, value }) => [key, value]))

test('Facebook and Instagram stay off until their own ID, secret and site address are set', () => {
  assert.equal(FB.redirectUri, 'https://bakery.example.test/api/workspace/connections/facebook/callback')
  assert.equal(IG.redirectUri, 'https://bakery.example.test/api/workspace/connections/instagram/callback')
  assert.equal(metaConfig('facebook', { ...ENV, FACEBOOK_APP_SECRET: '' }), null)
  assert.equal(metaConfig('instagram', { ...ENV, INSTAGRAM_APP_ID: 'abc' }), null)
  assert.equal(metaConfig('facebook', { ...ENV, BETTER_AUTH_URL: 'http://bakery.example.test' }), null)
  assert.equal(metaConfig('facebook', { ...ENV, FACEBOOK_LOGIN_CONFIG_ID: 'x' }), null)
  assert.ok(metaConfig('instagram', { ...ENV, BETTER_AUTH_URL: 'http://localhost:3000' }))
})

test('sign-in asks only for read access', () => {
  const facebook = new URL(facebookOAuth(FB).authorizeUrl('S'))
  assert.equal(facebook.searchParams.get('scope'), 'pages_show_list,pages_read_engagement')
  const configured = new URL(facebookOAuth(metaConfig('facebook', { ...ENV, FACEBOOK_LOGIN_CONFIG_ID: '333' })!).authorizeUrl('S'))
  assert.equal(configured.searchParams.get('config_id'), '333')
  assert.equal(configured.searchParams.has('scope'), false)
  const instagram = new URL(instagramOAuth(IG).authorizeUrl('S'))
  assert.equal(instagram.origin, 'https://www.instagram.com')
  assert.equal(instagram.searchParams.get('scope'), 'instagram_business_basic')
})

test('a bakery connects Facebook and imports its Page details', async () => {
  const { connect, view, run, meta, mongo } = await setUp()
  await connect('facebook')
  assert.equal((await view('facebook')).accountName, 'Flour House')
  const [choice] = (await run('facebook')).choices
  const found = byKey(choice.found)
  assert.equal(found.name, 'Flour House')
  assert.equal(found.instagram, 'https://instagram.com/flourhouse')
  const page = meta.calls.find(call => call.path === 'graph.facebook.com/900')!
  assert.equal(page.params.get('access_token'), 'page-token')
  assert.equal(page.params.get('appsecret_proof'), createHmac('sha256', 'fb-secret').update('page-token').digest('hex'))
  assert.doesNotMatch(JSON.stringify(mongo.collection('bakeryConnections').docs), /fb-long/)
  assert.doesNotMatch(JSON.stringify(choice), /page-token/)
})

test('a bakery connects Instagram and imports its profile', async () => {
  const { connect, view, run, records } = await setUp()
  await connect('instagram')
  assert.equal((await view('instagram')).accountName, '@flourhouse')
  assert.equal(records()[0].accountId, IG_ID)
  const found = byKey((await run('instagram')).choices[0].found)
  assert.deepEqual(found, { name: 'Flour House', about: 'Bread daily', website: 'https://flourhouse.com/', instagram: 'https://instagram.com/flourhouse' })
})

test('missing permissions, cancelling and mixed-up attempts connect nothing', async () => {
  const { meta, start, finish, records } = await setUp()
  assert.equal(await finish('facebook', await start('facebook'), 'access_denied'), 'cancelled')
  assert.equal(await finish('instagram', await start('facebook')), 'expired')
  meta.permissions = ['pages_show_list']
  assert.equal(await finish('facebook', await start('facebook')), 'failed')
  meta.igPermissions = 'instagram_business_manage_messages'
  assert.equal(await finish('instagram', await start('instagram')), 'failed')
  assert.equal(records().length, 0)
})

test('imports explain a missing Page and respect roles', async () => {
  const { meta, connect, run, workspace, bakery } = await setUp()
  await connect('facebook')
  meta.pages = []
  await assert.rejects(run('facebook'), { code: 'no_facebook_page' })
  await setRole(workspace, bakery.membership, 'employee')
  await assert.rejects(run('facebook'), WorkspaceForbiddenError)
})

test('Instagram renews, Facebook is checked, and expired access asks to reconnect', async () => {
  const { meta, connect, view, records, connections, run } = await setUp()
  await connect('instagram')
  await connect('facebook')
  for (const record of records()) record.refreshedAt = new Date(Date.now() - 7 * DAY)
  assert.equal((await renewDueConnections(connections)).renewed, 2)
  assert.ok(meta.calls.some(call => call.path === 'graph.instagram.com/refresh_access_token'))
  const facebook = records().find(record => record.provider === 'facebook')!
  facebook.expiresAt = new Date(Date.now() - 1000)
  assert.equal((await view('facebook')).state, 'needs-reconnecting')
  await assert.rejects(run('facebook'), { code: 'connection_needs_reconnecting' })
})

test('Meta errors are sorted without carrying Meta’s text', async () => {
  const meta = new FakeMeta()
  const facebook = facebookOAuth(FB, meta.send)
  for (const [status, code, kind] of [[400, 190, 'rejected'], [403, 200, 'rejected'], [400, 4, 'limited'], [500, 2, 'unavailable'], [400, 100, 'unexpected']] as const) {
    meta.fail = { status, code }
    await assert.rejects(facebook.account('t'), (error: ProviderError) => error.kind === kind && !error.message.includes('secret'))
  }
  meta.fail = { status: 400, code: 190 }
  await assert.rejects(facebook.refresh('t'), { kind: 'unavailable' })
  meta.fail = null
  meta.valid = false
  await assert.rejects(facebook.refresh('t'), { kind: 'rejected' })
  meta.noBio = true
  assert.equal((await instagramOAuth(IG, meta.send).profiles('t'))[0].username, 'flourhouse')
})

test('disconnecting ends Facebook access and tells Instagram owners to remove it', async () => {
  const { meta, connect, workspace, connections, bakery, records } = await setUp()
  await connect('facebook')
  await connect('instagram')
  assert.deepEqual(await disconnect(workspace, connections, bakery.actor, 'facebook', { bakeryId: bakery.bakeryId }), { revoked: true })
  assert.ok(meta.calls.some(call => call.method === 'DELETE' && call.path === 'graph.facebook.com/500/permissions'))
  assert.deepEqual(await disconnect(workspace, connections, bakery.actor, 'instagram', { bakeryId: bakery.bakeryId }), { revoked: false })
  assert.equal(records().length, 0)
})

test('only a request signed by Meta removes a connection', async () => {
  const sign = (body: string, secret = 'fb-secret') => {
    const payload = Buffer.from(body).toString('base64url')
    return `${createHmac('sha256', secret).update(payload).digest('base64url')}.${payload}`
  }
  const body = '{"algorithm":"HMAC-SHA256","user_id":"500"}'
  assert.equal(signedMetaUser(sign(body), 'fb-secret'), '500')
  assert.equal(signedMetaUser(sign(`{"algorithm":"HMAC-SHA256","user_id":${IG_ID}}`), 'fb-secret'), IG_ID)
  assert.equal(signedMetaUser(sign(body, 'other'), 'fb-secret'), null)
  assert.equal(signedMetaUser('nonsense', 'fb-secret'), null)
  assert.equal(parseMeta('not json').id, undefined)

  const { connect, connections, records, mongo } = await setUp()
  await connect('facebook')
  await connect('instagram')
  assert.equal(await removeMetaAccount(connections, 'facebook', '500'), 1)
  assert.deepEqual(records().map(record => record.provider), ['instagram'])
  assert.doesNotMatch(JSON.stringify(mongo.collection('connectionAudit').docs), /"500"/)
  assert.equal(mongo.collection('connectionAccounts').docs.length, 1)
})

function memorySettings() {
  let saved: BusinessSettings | null = null
  const settings: SettingsStore = {
    read: async () => saved,
    write: async (_id, revision, profile) => (saved = { revision: revision + 1, profile }),
  }
  return { settings, saved: () => saved }
}

test('connecting saves the details and fills only empty business fields', async () => {
  const { connect, workspace, connections, bakery, records, view, run } = await setUp()
  const { settings, saved } = memorySettings()
  await connect('facebook')
  const stored = await storeOnConnect(workspace, settings, connections, bakery.actor, bakery.bakeryId, 'facebook')
  assert.equal(stored.saved, true)
  assert.ok(stored.filled > 0)
  assert.equal(saved()?.profile.values.name, 'Little Loaves')
  assert.equal(saved()?.profile.values.about, 'Small-batch bread')
  assert.equal(saved()?.profile.sources.about, 'Facebook')
  assert.equal(records()[0].details?.profiles[0].name, 'Flour House')
  assert.equal((await view('facebook')).details?.profiles.length, 1)

  records()[0].expiresAt = new Date(Date.now() - 1000)
  const [choice] = (await run('facebook')).choices
  assert.equal(byKey(choice.found).about, 'Small-batch bread')
  assert.match(choice.notes[0], /saved earlier/)

  await connect('facebook')
  assert.ok(records()[0].details)
})

test('an address and unclear values wait for the owner', () => {
  const listing = facebookListing({ name: 'X', about: 'Bread', single_line_address: '1 High St, Salem, MA', hours: 'Most days' })
  const { profile } = fillEmpty({ values: { name: 'Mine' }, sources: {} }, listing)
  assert.deepEqual(profile.values, { name: 'Mine', about: 'Bread' })
})

test('a failed read leaves the connection in place', async () => {
  const { connect, meta, workspace, connections, bakery, view } = await setUp()
  await connect('instagram')
  meta.fail = { status: 500, code: 2 }
  const stored = await storeOnConnect(workspace, memorySettings().settings, connections, bakery.actor, bakery.bakeryId, 'instagram')
  assert.deepEqual(stored, { saved: false, filled: 0, pages: 0 })
  assert.equal((await view('instagram')).state, 'connected')
})

test('owners are reminded a week before the 60 days run out', async () => {
  const { connect, records, bakery } = await setUp()
  await bakery.connect()
  await connect('instagram')
  const instagram = records().find(record => record.provider === 'instagram')!
  const start = instagram.createdAt.getTime()
  assert.equal(reconnectOf(instagram, start).state, 'fine')
  assert.deepEqual(reconnectNotices(records(), start), [])
  assert.deepEqual(reconnectNotices(records(), start + 55 * DAY).map(({ name, state }) => [name, state]), [['Instagram', 'soon']])
  instagram.expiresAt = new Date(start + 120 * DAY)
  assert.equal(reconnectOf(instagram, start + 61 * DAY).state, 'due')
})