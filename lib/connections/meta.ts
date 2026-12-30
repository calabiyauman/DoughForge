import { createHmac, timingSafeEqual } from 'node:crypto'
import { ProviderError, type OAuthProvider, type ProviderErrorKind, type TokenGrant } from './types'

export type MetaId = 'facebook' | 'instagram'
export const META_IDS: readonly MetaId[] = ['facebook', 'instagram']

export const GRAPH_VERSION = 'v27.0'
const FACEBOOK_GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`
const INSTAGRAM_GRAPH = 'https://graph.instagram.com'
const DAY = 24 * 60 * 60 * 1000
const LONG_LIVED = 60 * DAY
const MAX_PAGES = 10
const TIMEOUT = 8_000

export const FACEBOOK_SCOPES = ['pages_show_list', 'pages_read_engagement'] as const
export const INSTAGRAM_SCOPES = ['instagram_business_basic'] as const

const PAGE_FIELDS = [
  'id', 'name', 'about', 'description', 'category', 'phone', 'emails', 'website', 'link', 'username',
  'hours', 'products', 'single_line_address', 'location',
]
const INSTAGRAM_FIELDS = ['id', 'username', 'name', 'biography', 'website']

export interface MetaConfig {
  appId: string
  secret: string
  redirectUri: string
  // Facebook Login for Business configuration. Without one, the permissions are asked for directly.
  configId?: string
}

type Json = Record<string, unknown>

export interface Meta extends OAuthProvider {
  // The Pages or the Instagram profile this connection can read, limited to the fields we import.
  profiles(accessToken: string): Promise<Json[]>
}

const localHosts = ['localhost', '127.0.0.1', '[::1]']
const isId = (value: string) => /^\d{1,30}$/.test(value)

export function metaConfig(provider: MetaId, env: Record<string, string | undefined> = process.env): MetaConfig | null {
  const prefix = provider.toUpperCase()
  const appId = env[`${prefix}_APP_ID`]?.trim() ?? ''
  const secret = env[`${prefix}_APP_SECRET`]?.trim() ?? ''
  if (!isId(appId) || !secret) return null
  let base: URL
  try {
    base = new URL(env.BETTER_AUTH_URL?.trim() ?? '')
  } catch {
    return null
  }
  if (base.protocol !== 'https:' && !(localHosts.includes(base.hostname) && base.protocol === 'http:')) return null
  const configId = provider === 'facebook' ? env.FACEBOOK_LOGIN_CONFIG_ID?.trim() ?? '' : ''
  if (configId && !isId(configId)) return null
  return {
    appId, secret, redirectUri: `${base.origin}/api/workspace/connections/${provider}/callback`,
    ...(configId && { configId }),
  }
}

const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const list = (value: unknown): Json[] => Array.isArray(value) ? value.map(object) : []
const pick = (value: Json, keys: readonly string[]): Json => Object.fromEntries(keys.filter(key => key in value).map(key => [key, value[key]]))

// Meta IDs can be longer than a JavaScript number holds exactly, so they are kept as text.
export function parseMeta(raw: string): Json {
  try {
    return object(JSON.parse(raw.replace(/("(?:id|user_id|app_id)"\s*:\s*)(\d{1,30})(?=\s*[,}])/g, '$1"$2"')))
  } catch {
    return {}
  }
}

// Returns the account Meta names in a request signed with our app secret.
export function signedMetaUser(signedRequest: string, secret: string): string | null {
  const [signature, payload, extra] = signedRequest.split('.')
  if (!signature || !payload || extra !== undefined) return null
  const given = Buffer.from(signature, 'base64url')
  const expected = createHmac('sha256', secret).update(payload).digest()
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  const data = parseMeta(Buffer.from(payload, 'base64url').toString('utf8'))
  if (String(data.algorithm).toUpperCase() !== 'HMAC-SHA256') return null
  const userId = text(data.user_id)
  return isId(userId) ? userId : null
}

function metaId(value: unknown): string {
  const id = text(value)
  if (!isId(id)) throw new ProviderError('unexpected', 'account')
  return id
}

function tokenOf(body: Json): string {
  const token = text(body.access_token)
  if (!token) throw new ProviderError('unexpected', 'token')
  return token
}

function errorKind(status: number, body: Json): ProviderErrorKind {
  const error = object(body.error)
  const code = Number(error.code ?? body.code)
  if (code === 190 || code === 102 || status === 401) return 'rejected'
  if (code === 10 || code === 3 || (code >= 200 && code < 300) || status === 403) return 'rejected'
  if (status === 429 || [4, 17, 32, 341, 613].includes(code) || (code >= 80000 && code < 80100)) return 'limited'
  if (status >= 500 || code === 1 || code === 2 || error.is_transient === true) return 'unavailable'
  return 'unexpected'
}

function grant(body: Json, accountId: string): TokenGrant {
  const accessToken = tokenOf(body)
  const seconds = Number(body.expires_in)
  const expiresAt = new Date(Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : LONG_LIVED))
  // Meta renews with the access token itself.
  return { accessToken, refreshToken: accessToken, accountId, expiresAt }
}

function client(send: typeof fetch) {
  return async function call(url: string, params: Record<string, string>, method: 'GET' | 'POST' | 'DELETE' = 'GET'): Promise<Json> {
    const form = new URLSearchParams(params)
    let response: Response
    try {
      response = await send(method === 'POST' ? url : `${url}?${form}`, {
        method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT),
        ...(method === 'POST' && { body: form }),
      })
    } catch {
      throw new ProviderError('unavailable')
    }
    const body = parseMeta(await response.text().catch(() => ''))
    if (!response.ok || body.error) throw new ProviderError(errorKind(response.status, body))
    return body
  }
}

export function facebookOAuth(config: MetaConfig, send: typeof fetch = fetch): Meta {
  const { appId, secret, redirectUri, configId } = config
  const call = client(send)
  const signed = (token: string) => ({ access_token: token, appsecret_proof: createHmac('sha256', secret).update(token).digest('hex') })
  const app = signed(`${appId}|${secret}`)
  const get = (path: string, token: string, params: Record<string, string> = {}) => call(`${FACEBOOK_GRAPH}/${path}`, { ...params, ...signed(token) })

  async function inspect(token: string): Promise<Json> {
    // A refused app token is our own setup problem, so it must not end every bakery’s connection.
    const body = await call(`${FACEBOOK_GRAPH}/debug_token`, { input_token: token, ...app }).catch(error => {
      throw error instanceof ProviderError && error.kind === 'rejected' ? new ProviderError('unavailable') : error
    })
    const data = object(body.data)
    if (typeof data.is_valid !== 'boolean') throw new ProviderError('unexpected', 'token')
    if (!data.is_valid) throw new ProviderError('rejected')
    if (text(data.app_id) !== appId) throw new ProviderError('unexpected', 'token')
    return data
  }

  async function pages(token: string, fields: string): Promise<Json[]> {
    return list((await get('me/accounts', token, { fields, limit: String(MAX_PAGES) })).data).slice(0, MAX_PAGES)
  }

  async function page(entry: Json, token: string): Promise<Json> {
    const id = metaId(entry.id)
    const pageToken = text(entry.access_token) || token
    const details = pick(await get(id, pageToken, { fields: PAGE_FIELDS.join(',') }), PAGE_FIELDS)
    // The linked Instagram username is a bonus. Some Pages won’t share it with these permissions.
    const linked = await get(id, pageToken, { fields: 'instagram_business_account{username}' }).catch(() => ({}))
    const username = text(object(object(linked).instagram_business_account).username)
    return username ? { ...details, instagram_business_account: { username } } : details
  }

  return {
    environment: 'production',
    scopes: FACEBOOK_SCOPES,
    redirectUri,
    authorizeUrl(state) {
      const query = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, state, response_type: 'code',
        ...(configId ? { config_id: configId } : { scope: FACEBOOK_SCOPES.join(',') }),
      })
      return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${query}`
    },
    async exchange(code) {
      const credentials = { client_id: appId, client_secret: secret }
      const short = tokenOf(await call(`${FACEBOOK_GRAPH}/oauth/access_token`, { ...credentials, redirect_uri: redirectUri, code }))
      const long = await call(`${FACEBOOK_GRAPH}/oauth/access_token`, { ...credentials, grant_type: 'fb_exchange_token', fb_exchange_token: short })
      return grant(long, metaId((await inspect(tokenOf(long))).user_id))
    },
    // Facebook doesn’t extend a person’s sign-in from the server. This checks it still works and keeps its end date.
    async refresh(token) {
      const data = await inspect(token)
      const ends = [Number(data.expires_at), Number(data.data_access_expires_at)].filter(value => Number.isFinite(value) && value > 0)
      const expiresAt = new Date(ends.length ? Math.min(...ends) * 1000 : Date.now() + LONG_LIVED)
      if (expiresAt.getTime() <= Date.now()) throw new ProviderError('rejected')
      return { accessToken: token, refreshToken: token, accountId: metaId(data.user_id), expiresAt }
    },
    async account(token) {
      const me = await get('me', token, { fields: 'id,name' })
      const names = (await pages(token, 'id,name')).map(entry => text(entry.name).trim()).filter(Boolean)
      return { id: metaId(me.id), name: names.length ? names.join(', ') : text(me.name) }
    },
    async grantedScopes(token) {
      const permissions = list((await get('me/permissions', token)).data)
      return permissions.filter(row => row.status === 'granted').map(row => text(row.permission)).filter(Boolean)
    },
    async revokeAccount(accountId) {
      await call(`${FACEBOOK_GRAPH}/${metaId(accountId)}/permissions`, app, 'DELETE')
    },
    // Facebook can only end every sign-in for this person, which would also end the live connection.
    async revokeToken() {},
    async profiles(token) {
      return Promise.all((await pages(token, 'id,access_token')).map(entry => page(entry, token)))
    },
  }
}

function scopeList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : text(value).split(',')
  return items.map(item => text(item).trim()).filter(Boolean)
}

export function instagramOAuth(config: MetaConfig, send: typeof fetch = fetch): Meta {
  const { appId, secret, redirectUri } = config
  const call = client(send)
  const me = (token: string, fields: string) => call(`${INSTAGRAM_GRAPH}/${GRAPH_VERSION}/me`, { fields, access_token: token })

  return {
    environment: 'production',
    scopes: INSTAGRAM_SCOPES,
    redirectUri,
    authorizeUrl(state) {
      const query = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, response_type: 'code', scope: INSTAGRAM_SCOPES.join(','), state,
      })
      return `https://www.instagram.com/oauth/authorize?${query}`
    },
    async exchange(code) {
      const body = await call('https://api.instagram.com/oauth/access_token', {
        client_id: appId, client_secret: secret, grant_type: 'authorization_code', redirect_uri: redirectUri, code: code.replace(/#_$/, ''),
      }, 'POST')
      const short = list(body.data)[0] ?? body
      const long = await call(`${INSTAGRAM_GRAPH}/access_token`, { grant_type: 'ig_exchange_token', client_secret: secret, access_token: tokenOf(short) })
      const scopes = scopeList(short.permissions)
      return { ...grant(long, metaId((await me(tokenOf(long), 'id')).id)), ...(scopes.length && { scopes }) }
    },
    async refresh(token) {
      const body = await call(`${INSTAGRAM_GRAPH}/refresh_access_token`, { grant_type: 'ig_refresh_token', access_token: token })
      return grant(body, metaId((await me(tokenOf(body), 'id')).id))
    },
    async account(token) {
      const user = await me(token, 'id,username')
      const username = text(user.username)
      return { id: metaId(user.id), name: username ? `@${username}` : '' }
    },
    // Instagram reports permissions only during the exchange. Reading the profile shows the basic one works.
    async grantedScopes(token) {
      metaId((await me(token, 'id')).id)
      return [...INSTAGRAM_SCOPES]
    },
    // Instagram offers no way for an app to end its own access. The owner is told where to remove it.
    async revokeAccount() {
      throw new ProviderError('unexpected')
    },
    async revokeToken() {},
    async profiles(token) {
      try {
        return [pick(await me(token, INSTAGRAM_FIELDS.join(',')), INSTAGRAM_FIELDS)]
      } catch (error) {
        // If Instagram won’t share the bio or website this way, the name and username still come through.
        if (!(error instanceof ProviderError) || error.kind !== 'unexpected') throw error
        return [pick(await me(token, 'id,username,name'), INSTAGRAM_FIELDS)]
      }
    },
  }
}
