import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { squareConfig, squareOAuth } from '../lib/connections/square'
import { tokenVault } from '../lib/connections/vault'
import { roleAllows } from '../lib/workspace/authorization'

const key = (fill: number, version = 'v1') => `${version}:${Buffer.alloc(32, fill).toString('base64')}`
const owner = { bakeryId: 'b1', provider: 'square', environment: 'sandbox', connectionId: 'c1' } as const
const tokens = { accessToken: 'SECRET-access', refreshToken: 'SECRET-refresh' }
const vaultFor = (value: string | undefined, more = {}) => tokenVault({ CONNECTIONS_ENCRYPTION_KEY: value, ...more })

test('a missing, malformed or reused encryption key turns connections off', () => {
  const plain = Buffer.alloc(32, 1).toString('base64')
  for (const value of [undefined, '', plain, `v1:${plain.slice(4)}`, 'v1:short', `v1:${Buffer.alloc(16, 1).toString('base64')}`, `${key(1)},${key(2)}`, `${key(1)},nonsense`, `x1:${plain}`]) {
    assert.equal(vaultFor(value), null, String(value))
  }
  assert.equal(vaultFor(key(1), { BETTER_AUTH_SECRET: plain }), null)
  assert.ok(vaultFor(key(1)))
})

test('tokens are encrypted with a new nonce and open only for the same connection', () => {
  const vault = vaultFor(key(1))!
  const sealed = vault.seal(owner, tokens)
  assert.doesNotMatch(JSON.stringify(sealed), /SECRET/)
  assert.notEqual(sealed.nonce, vault.seal(owner, tokens).nonce)
  assert.equal(Buffer.from(sealed.nonce, 'base64').length, 12)
  assert.deepEqual(vault.open(owner, sealed), tokens)
  for (const change of [{ bakeryId: 'b2' }, { connectionId: 'c2' }, { environment: 'production' as const }]) assert.equal(vault.open({ ...owner, ...change }, sealed), null)
  const flipped = Buffer.from(sealed.data, 'base64')
  flipped[0] ^= 1
  assert.equal(vault.open(owner, { ...sealed, data: flipped.toString('base64') }), null)
  assert.equal(vault.open(owner, { ...sealed, tag: sealed.tag.slice(0, 8) }), null)
  assert.equal(vaultFor(key(2))!.open(owner, sealed), null)
  // A new key goes first; the old one still opens what it sealed.
  const rotated = vaultFor(`${key(2, 'v2')},${key(1)}`)!
  assert.deepEqual(rotated.open(owner, sealed), tokens)
  assert.equal(rotated.seal(owner, tokens).keyVersion, 'v2')
})

const sandbox = {
  SQUARE_ENVIRONMENT: 'sandbox', SQUARE_APPLICATION_ID: 'sandbox-sq0idb-x', SQUARE_APPLICATION_SECRET: 'sandbox-sq0csb-x', BETTER_AUTH_URL: 'http://localhost:3000',
}
const production = {
  SQUARE_ENVIRONMENT: 'production', SQUARE_PRODUCTION_ENABLED: 'true', SQUARE_APPLICATION_ID: 'sq0idp-x', SQUARE_APPLICATION_SECRET: 'sq0csp-x', BETTER_AUTH_URL: 'https://bakery.example.test',
}

test('Square is off unless every part is set and from one environment', () => {
  assert.equal(squareConfig(sandbox)?.redirectUri, 'http://localhost:3000/api/workspace/connections/square/callback')
  assert.equal(squareConfig(production)?.redirectUri, 'https://bakery.example.test/api/workspace/connections/square/callback')
  for (const name of Object.keys(sandbox)) assert.equal(squareConfig({ ...sandbox, [name]: '' }), null, name)
  for (const change of [
    { SQUARE_ENVIRONMENT: 'production' }, { SQUARE_ENVIRONMENT: 'live' }, { SQUARE_APPLICATION_ID: 'sq0idp-x' }, { SQUARE_APPLICATION_SECRET: 'sq0csp-x' },
    { BETTER_AUTH_URL: 'http://bakery.example.test' }, { BETTER_AUTH_URL: 'https://bakery.example.test/app' }, { BETTER_AUTH_URL: 'https://user:pw@bakery.example.test' },
  ]) assert.equal(squareConfig({ ...sandbox, ...change }), null, JSON.stringify(change))
  // Real accounts need a yes of their own, and that yes changes nothing in the sandbox.
  for (const value of [undefined, '', 'false', '1', 'TRUE']) assert.equal(squareConfig({ ...production, SQUARE_PRODUCTION_ENABLED: value }), null, String(value))
  assert.equal(squareConfig({ ...sandbox, SQUARE_PRODUCTION_ENABLED: 'true' })?.environment, 'sandbox')
  for (const url of ['http://localhost:3000', 'https://localhost:3000', 'http://bakery.example.test']) assert.equal(squareConfig({ ...production, BETTER_AUTH_URL: url }), null, url)
})

test('the authorize link asks for the two read permissions and a fresh sign-in in production', () => {
  const link = (env: Record<string, string>) => new URL(squareOAuth(squareConfig(env)!).authorizeUrl('STATE'))
  const live = link(production)
  assert.equal(live.origin + live.pathname, 'https://connect.squareup.com/oauth2/authorize')
  assert.deepEqual(Object.fromEntries(live.searchParams), { client_id: 'sq0idp-x', scope: 'MERCHANT_PROFILE_READ ORDERS_READ', state: 'STATE', session: 'false' })
  const trial = link(sandbox)
  assert.equal(trial.origin, 'https://connect.squareupsandbox.com')
  assert.equal(trial.searchParams.has('session'), false)
})

test('only owners connect, owners and managers sync, everyone can read status', () => {
  const allowed = (['owner', 'manager', 'employee'] as const).map(role =>
    (['manage-connections', 'sync-connections', 'read-connections'] as const).map(action => roleAllows(role, action)))
  assert.deepEqual(allowed, [[true, true, true], [false, true, true], [false, false, true]])
})

test('the assistant has no path to connections, and only this feature can open tokens', () => {
  const files = ['app', 'components', 'lib'].flatMap(folder =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(name => /\.tsx?$/.test(name)).map(name => path.join(folder, name)))
  const using = (pattern: RegExp) => files.filter(file => pattern.test(readFileSync(file, 'utf8'))).map(file => file.split(path.sep).join('/'))
  assert.deepEqual(using(/connections\/(?:service|store|server|vault|square)|lib\/social\//).filter(file => /assistant/i.test(file)), [])
  assert.deepEqual(using(/vault\??\.open\(/), ['lib/connections/service.ts'])
})
