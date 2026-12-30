import { createHmac, timingSafeEqual } from 'node:crypto'
import { ProviderError, type OAuthProvider, type PageChoice, type ProviderErrorKind, type TokenGrant } from './types'

export type MetaId = 'facebook' | 'instagram'
export const META_IDS: readonly MetaId[] = ['facebook', 'instagram']

export const GRAPH_VERSION = 'v27.0'
const FACEBOOK_GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`
const INSTAGRAM_GRAPH = 'https://graph.instagram.com'
const DAY = 24 * 60 * 60 * 1000
const LONG_LIVED = 60 * DAY
const MAX_PAGES = 25
const TIMEOUT = 8_000
const UPLOAD_TIMEOUT = 30_000

export const FACEBOOK_SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'] as const
export const MESSAGING_SCOPES = ['pages_messaging', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_messages', 'business_management'] as const
export const INSTAGRAM_SCOPES = ['instagram_business_basic'] as const
// Inbox stores incoming messages, attachments, unsends and Page echoes. Other Messenger fields are left off.
export const PAGE_WEBHOOK_FIELDS = 'messages,message_echoes'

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
  profiles(accessToken: string, pageId?: string): Promise<Json[]>
}

export interface ManagedPage extends PageChoice {
  token: string
  tasks: string[]
}

export interface PostContent {
  message: string
  image?: { bytes: Uint8Array; contentType: string }
  scheduleAt?: Date
}

export interface PostStats {
  reactions: number | null
  comments: number | null
  shares: number | null
  published: boolean
}

export interface PageThreadMessage {
  id: string
  fromId: string
  text: string
  attachments: string[]
  unsupported: boolean
  at: Date
}

export interface PageThread {
  id: string
  customerId: string
  name: string
  messages: PageThreadMessage[]
  // Graph `after` cursor for older messages in this conversation. Empty when this page is the last.
  messagesAfter: string
}

export interface PageConversationList {
  threads: PageThread[]
  // Graph `after` cursor for the next page of conversations. Empty when this page is the last.
  after: string
}

export interface PageMessageList {
  messages: PageThreadMessage[]
  after: string
}

export interface PageStats {
  followers: number | null
  likes: number | null
}

export interface Facebook extends Meta {
  // Turns a user token from Facebook Login into a long-lived grant for Page listing.
  fromAccessToken(accessToken: string): Promise<TokenGrant>
  // Only Pages this person can post to.
  managedPages(accessToken: string): Promise<ManagedPage[]>
  linkedInstagram(pageId: string, pageToken: string): Promise<{ id: string; name: string } | null>
  subscribe(pageId: string, pageToken: string): Promise<void>
  unsubscribe(pageId: string, pageToken: string): Promise<void>
  pageStats(pageId: string, pageToken: string): Promise<PageStats>
  postStats(postId: string, pageToken: string): Promise<PostStats>
  publish(pageId: string, pageToken: string, post: PostContent): Promise<string>
  editPost(postId: string, pageToken: string, message: string): Promise<void>
  deletePost(postId: string, pageToken: string): Promise<void>
  sendMessage(pageId: string, pageToken: string, recipient: string, message: string): Promise<string>
  customerName(customerId: string, pageToken: string, channel: 'messenger' | 'instagram'): Promise<string>
  pageConversations(pageId: string, pageToken: string, channel: 'messenger' | 'instagram', pageIds: readonly string[], after?: string): Promise<PageConversationList>
  pageMessages(threadId: string, pageToken: string, after?: string): Promise<PageMessageList>
}

export function isFacebook(provider: Meta | null | undefined): provider is Facebook {
  return !!provider && 'managedPages' in provider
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

// For Page actions, only a dead sign-in should end the connection.
function actionError(status: number, body: Json): ProviderError {
  const error = object(body.error)
  const code = Number(error.code ?? body.code)
  const subcode = Number(error.error_subcode)
  if (code === 190 || code === 102) return new ProviderError('rejected')
  if (subcode === 2018278 || subcode === 2534022) return new ProviderError('unexpected', 'window')
  if (code === 551 || subcode === 1545041) return new ProviderError('unexpected', 'person')
  const kind = errorKind(status, body)
  if (kind === 'rejected') return new ProviderError('unexpected', 'permission')
  if (code === 100 && subcode === 33) return new ProviderError('unexpected', 'missing')
  return new ProviderError(kind)
}

function client(send: typeof fetch, describe: (status: number, body: Json) => ProviderError = (status, body) => new ProviderError(errorKind(status, body))) {
  return async function call(url: string, params: Record<string, string>, method: 'GET' | 'POST' | 'DELETE' = 'GET', file?: Blob): Promise<Json> {
    const form = new URLSearchParams(params)
    let upload: FormData | undefined
    if (file) {
      upload = new FormData()
      for (const [key, value] of Object.entries(params)) upload.append(key, value)
      upload.append('source', file, `photo.${file.type.split('/')[1] ?? 'jpg'}`)
    }
    let response: Response
    try {
      response = await send(method === 'POST' ? url : `${url}?${form}`, {
        method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(upload ? UPLOAD_TIMEOUT : TIMEOUT),
        ...(method === 'POST' && { body: upload ?? form }),
      })
    } catch {
      throw new ProviderError('unavailable')
    }
    const body = parseMeta(await response.text().catch(() => ''))
    if (!response.ok || body.error) throw describe(response.status, body)
    return body
  }
}

const count = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const total = (value: unknown): number | null => count(object(object(value).summary).total_count)
const isPostId = (value: string) => /^\d{1,30}(_\d{1,30})?$/.test(value)
const MAX_THREADS = 25
const MAX_THREAD_MESSAGES = 25
const MESSAGE_FIELDS = 'id,message,from,created_time,attachments,sticker'
const THREAD_FIELDS = `id,participants,messages.limit(${MAX_THREAD_MESSAGES}){${MESSAGE_FIELDS}}`
const isThreadId = (value: string) => /^[A-Za-z0-9._:-]{1,120}$/.test(value)
const graphCursor = (value: unknown): string => {
  const cursor = text(value)
  return cursor && cursor.length <= 500 && !/\s/.test(cursor) ? cursor : ''
}

function pagingAfter(body: Json): string {
  const paging = object(body.paging)
  if (!text(paging.next)) return ''
  const after = graphCursor(object(paging.cursors).after)
  if (after) return after
  try {
    return graphCursor(new URL(text(paging.next)).searchParams.get('after'))
  } catch {
    return ''
  }
}

function threadKey(value: string): string {
  if (!isThreadId(value)) throw new ProviderError('unexpected', 'missing')
  return value
}

function nested(value: unknown): Json[] {
  return Array.isArray(value) ? list(value) : list(object(value).data)
}

function graphTime(value: unknown): Date {
  const at = new Date(text(value))
  return Number.isFinite(at.getTime()) ? at : new Date()
}

function threadMessage(entry: Json): PageThreadMessage | null {
  const id = text(entry.id).slice(0, 300)
  if (!id) return null
  const attachments = nested(entry.attachments).map(item => text(item.mime_type).split('/')[0] || text(item.type) || 'file')
    .map(kind => kind.replace(/[^a-z_]/g, '').slice(0, 20) || 'file').slice(0, 5)
  if (text(entry.sticker) && !attachments.length) attachments.push('image')
  return {
    id, fromId: text(object(entry.from).id), text: text(entry.message).slice(0, 8_000), attachments,
    unsupported: entry.is_unsupported === true, at: graphTime(entry.created_time),
  }
}

function asMessages(value: unknown): PageThreadMessage[] {
  return nested(value).flatMap(item => {
    const parsed = threadMessage(item)
    return parsed ? [parsed] : []
  }).sort((left, right) => left.at.getTime() - right.at.getTime())
}

function asThread(entry: Json, pageIds: readonly string[]): PageThread | null {
  const people = nested(entry.participants)
  const customer = people.find(person => isId(text(person.id)) && !pageIds.includes(text(person.id)))
  if (!customer) return null
  const id = text(entry.id).slice(0, 120)
  return {
    id: isThreadId(id) ? id : '', customerId: text(customer.id),
    name: (text(customer.name) || text(customer.username)).trim().slice(0, 120),
    messages: asMessages(entry.messages), messagesAfter: pagingAfter(object(entry.messages)),
  }
}

function postId(value: unknown): string {
  const id = text(value)
  if (!isPostId(id)) throw new ProviderError('unexpected', 'post')
  return id
}

export function pictureOf(value: unknown): string {
  try {
    const url = new URL(text(object(object(value).data).url))
    const host = url.hostname
    return url.protocol === 'https:' && (host.endsWith('.fbcdn.net') || host.endsWith('.facebook.com') || host.endsWith('.fbsbx.com')) ? url.href : ''
  } catch {
    return ''
  }
}

export function facebookOAuth(config: MetaConfig, send: typeof fetch = fetch): Facebook {
  const { appId, secret, redirectUri, configId } = config
  const call = client(send)
  const act = client(send, actionError)
  const signed = (token: string) => ({ access_token: token, appsecret_proof: createHmac('sha256', secret).update(token).digest('hex') })
  const app = signed(`${appId}|${secret}`)
  const get = (path: string, token: string, params: Record<string, string> = {}) => call(`${FACEBOOK_GRAPH}/${path}`, { ...params, ...signed(token) })
  const onPage = (path: string, token: string, params: Record<string, string> = {}, method: 'GET' | 'POST' | 'DELETE' = 'GET', file?: Blob) =>
    act(`${FACEBOOK_GRAPH}/${path}`, { ...params, ...signed(token) }, method, file)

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
    optionalScopes: MESSAGING_SCOPES,
    redirectUri,
    authorizeUrl(state) {
      const query = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, state, response_type: 'code',
        ...(configId ? { config_id: configId } : { scope: [...FACEBOOK_SCOPES, ...MESSAGING_SCOPES].join(',') }),
      })
      return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${query}`
    },
    async exchange(code) {
      const credentials = { client_id: appId, client_secret: secret }
      const short = tokenOf(await call(`${FACEBOOK_GRAPH}/oauth/access_token`, { ...credentials, redirect_uri: redirectUri, code }))
      return this.fromAccessToken(short)
    },
    async fromAccessToken(accessToken) {
      const credentials = { client_id: appId, client_secret: secret }
      const long = await call(`${FACEBOOK_GRAPH}/oauth/access_token`, { ...credentials, grant_type: 'fb_exchange_token', fb_exchange_token: accessToken })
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
      return { id: metaId(me.id), name: text(me.name).trim() || 'Facebook' }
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
    async profiles(token, pageId) {
      const entries = (await pages(token, 'id,access_token')).filter(entry => !pageId || entry.id === pageId)
      return Promise.all(entries.slice(0, 10).map(entry => page(entry, token)))
    },
    async managedPages(token) {
      const entries = await pages(token, 'id,name,access_token,tasks,picture{url}')
      return entries.flatMap(entry => {
        const tasks = Array.isArray(entry.tasks) ? entry.tasks.map(text).filter(Boolean) : []
        const name = text(entry.name).trim().slice(0, 200)
        const pageToken = text(entry.access_token)
        if (!name || !pageToken || !isId(text(entry.id)) || !(tasks.includes('CREATE_CONTENT') || tasks.includes('MANAGE'))) return []
        return [{ id: text(entry.id), name, picture: pictureOf(entry.picture), token: pageToken, tasks }]
      })
    },
    async linkedInstagram(pageId, token) {
      const linked = object((await onPage(metaId(pageId), token, { fields: 'instagram_business_account{id,username}' })).instagram_business_account)
      const id = text(linked.id)
      return isId(id) ? { id, name: text(linked.username).slice(0, 100) } : null
    },
    async subscribe(pageId, token) {
      const body = await onPage(`${metaId(pageId)}/subscribed_apps`, token, { subscribed_fields: PAGE_WEBHOOK_FIELDS }, 'POST')
      if (body.success !== true) throw new ProviderError('unexpected', 'messages')
    },
    async unsubscribe(pageId, token) {
      await onPage(`${metaId(pageId)}/subscribed_apps`, token, {}, 'DELETE')
    },
    async pageStats(pageId, token) {
      const body = await onPage(metaId(pageId), token, { fields: 'followers_count,fan_count' })
      return { followers: count(body.followers_count), likes: count(body.fan_count) }
    },
    async postStats(id, token) {
      const base = 'is_published,shares,reactions.summary(true).limit(0)'
      // Comment counts can need an extra permission, so the rest is still shown without them.
      const body = await onPage(postId(id), token, { fields: `${base},comments.summary(true).limit(0)` }).catch(error => {
        if (!(error instanceof ProviderError) || error.part !== 'permission') throw error
        return onPage(postId(id), token, { fields: base })
      })
      return {
        reactions: total(body.reactions), comments: total(body.comments), shares: count(object(body.shares).count) ?? 0,
        published: body.is_published !== false,
      }
    },
    async publish(pageId, token, { message, image, scheduleAt }) {
      const timing: Record<string, string> = scheduleAt ? { published: 'false', scheduled_publish_time: String(Math.floor(scheduleAt.getTime() / 1000)) } : {}
      const media: Record<string, string> = {}
      if (image) {
        const file = new Blob([new Uint8Array(image.bytes)], { type: image.contentType })
        const photo = await onPage(`${metaId(pageId)}/photos`, token, { published: 'false', ...(scheduleAt && { temporary: 'true' }) }, 'POST', file)
        media['attached_media[0]'] = JSON.stringify({ media_fbid: metaId(photo.id) })
        if (scheduleAt) timing.unpublished_content_type = 'SCHEDULED'
      }
      return postId((await onPage(`${metaId(pageId)}/feed`, token, { message, ...media, ...timing }, 'POST')).id)
    },
    async editPost(id, token, message) {
      const body = await onPage(postId(id), token, { message }, 'POST')
      if (body.success !== true) throw new ProviderError('unexpected', 'post')
    },
    async deletePost(id, token) {
      const body = await onPage(postId(id), token, {}, 'DELETE')
      if (body.success !== true) throw new ProviderError('unexpected', 'post')
    },
    async sendMessage(pageId, token, recipient, message) {
      const body = await onPage(`${metaId(pageId)}/messages`, token, {
        recipient: JSON.stringify({ id: metaId(recipient) }), messaging_type: 'RESPONSE', message: JSON.stringify({ text: message }),
      }, 'POST')
      const id = text(body.message_id)
      if (!id) throw new ProviderError('unexpected', 'message')
      return id
    },
    async customerName(customerId, token, channel) {
      const fields = channel === 'instagram' ? 'name,username' : 'first_name,last_name'
      const body = await onPage(metaId(customerId), token, { fields })
      const name = channel === 'instagram' ? text(body.name) || (text(body.username) && `@${text(body.username)}`) : `${text(body.first_name)} ${text(body.last_name)}`
      return name.trim().slice(0, 120)
    },
    async pageConversations(pageId, token, channel, pageIds, after) {
      const cursor = graphCursor(after)
      const body = await onPage(`${metaId(pageId)}/conversations`, token, {
        platform: channel === 'instagram' ? 'INSTAGRAM' : 'MESSENGER',
        fields: THREAD_FIELDS,
        limit: String(MAX_THREADS),
        ...(cursor && { after: cursor }),
      })
      return {
        threads: list(body.data).slice(0, MAX_THREADS).flatMap(entry => {
          const thread = asThread(entry, pageIds)
          return thread ? [thread] : []
        }),
        after: pagingAfter(body),
      }
    },
    async pageMessages(id, token, after) {
      const cursor = graphCursor(after)
      const body = await onPage(`${threadKey(id)}/messages`, token, {
        fields: MESSAGE_FIELDS,
        limit: String(MAX_THREAD_MESSAGES),
        ...(cursor && { after: cursor }),
      })
      return { messages: asMessages(body.data ?? body), after: pagingAfter(body) }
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
