import { DAY } from './connectionFixture'
import { FACEBOOK_SCOPES, metaConfig } from '@/lib/connections/meta'

export const META_ENV = {
  BETTER_AUTH_URL: 'https://bakery.example.test',
  FACEBOOK_APP_ID: '1111', FACEBOOK_APP_SECRET: 'fb-secret',
  INSTAGRAM_APP_ID: '2222', INSTAGRAM_APP_SECRET: 'ig-secret',
}
export const FB = metaConfig('facebook', META_ENV)!
export const IG = metaConfig('instagram', META_ENV)!
export const IG_ID = '17841405793187219'

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

function threadMessages(entry: Record<string, unknown> | undefined): unknown[] {
  if (!entry) return []
  if (Array.isArray(entry.messages)) return entry.messages
  const nested = object(entry.messages).data
  return Array.isArray(nested) ? nested : []
}

function pageGraph(all: unknown[], params: URLSearchParams, map: (entry: unknown) => unknown = entry => entry) {
  const size = 25
  const start = Math.max(0, Number(params.get('after') || 0) || 0)
  const data = all.slice(start, start + size).map(map)
  const next = start + data.length
  return {
    data,
    ...(next < all.length ? { paging: { cursors: { after: String(next) }, next: `https://graph.facebook.com/next?after=${next}` } } : {}),
  }
}

function withMessagePage(entry: unknown) {
  const thread = object(entry)
  const paged = pageGraph(threadMessages(thread), new URLSearchParams())
  return { ...thread, messages: paged }
}

export class FakeMeta {
  calls: { method: string; path: string; params: URLSearchParams; file?: Blob }[] = []
  permissions: string[] = [...FACEBOOK_SCOPES]
  igPermissions: unknown = ['instagram_business_basic']
  pages: Record<string, unknown>[] = [{ id: '900', name: 'Flour House', access_token: 'page-token', tasks: ['CREATE_CONTENT', 'MODERATE'] }]
  valid = true
  fail: { status: number; code: number; subcode?: number } | null = null
  noBio = false
  noComments = false
  subscribeFail = false
  subscribed = new Map<string, string>()
  history: Record<string, unknown[]> = { MESSENGER: [], INSTAGRAM: [] }
  user = '500'
  email = 'pat@example.test'
  emailVerified: boolean | undefined = undefined
  private next = 0

  send = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    let file: Blob | undefined
    let params = method === 'POST' ? new URLSearchParams(String(init?.body)) : url.searchParams
    if (init?.body instanceof FormData) {
      params = new URLSearchParams()
      for (const [key, value] of init.body.entries()) {
        if (typeof value === 'string') params.set(key, value)
        else file = value
      }
    }
    const path = `${url.host}${url.pathname.replace(/\/v\d+\.\d+/, '')}`
    this.calls.push({ method, path, params, ...(file && { file }) })
    if (this.fail) return Response.json({ error: { code: this.fail.code, error_subcode: this.fail.subcode, message: 'secret detail' } }, { status: this.fail.status })
    const reply = (body: unknown) => Response.json(body)
    if (path.startsWith('graph.facebook.com/900_')) {
      if (method !== 'GET') return reply({ success: true })
      if (this.noComments && params.get('fields')?.includes('comments')) return Response.json({ error: { code: 10 } }, { status: 400 })
      return reply({ is_published: true, shares: { count: 2 }, reactions: { summary: { total_count: 12 } }, ...(this.noComments ? {} : { comments: { summary: { total_count: 3 } } }) })
    }
    if (/^graph\.facebook\.com\/\d+\/conversations$/.test(path)) {
      const platform = (params.get('platform') ?? 'MESSENGER').toUpperCase()
      return reply(pageGraph(this.history[platform] ?? [], params, entry => withMessagePage(entry)))
    }
    if (/^graph\.facebook\.com\/[A-Za-z0-9._:-]+\/messages$/.test(path) && method === 'GET') {
      const threadId = path.split('/')[1]
      const thread = [...(this.history.MESSENGER ?? []), ...(this.history.INSTAGRAM ?? [])].map(object).find(entry => entry.id === threadId)
      const messages = threadMessages(thread)
      return reply(pageGraph(messages, params))
    }
    if (/^graph\.facebook\.com\/\d+\/subscribed_apps$/.test(path)) {
      const pageId = path.split('/')[1]
      if (method === 'POST') {
        if (this.subscribeFail) return Response.json({ error: { code: 200, message: 'secret detail' } }, { status: 403 })
        this.subscribed.set(pageId, params.get('subscribed_fields') ?? '')
        return reply({ success: true })
      }
      if (method === 'DELETE') {
        this.subscribed.delete(pageId)
        return reply({ success: true })
      }
      const fields = this.subscribed.get(pageId)
      return reply({ data: fields ? [{ id: '1111', subscribed_fields: fields.split(',') }] : [] })
    }
    switch (path) {
      case 'graph.facebook.com/oauth/access_token':
        return params.get('grant_type') ? reply({ access_token: 'fb-long', expires_in: 60 * 86400 }) : reply({ access_token: 'fb-short' })
      case 'graph.facebook.com/debug_token':
        return reply({ data: { is_valid: this.valid, app_id: '1111', user_id: this.user, expires_at: Math.floor((Date.now() + 50 * DAY) / 1000) } })
      case 'graph.facebook.com/me':
        return reply({
          id: this.user, name: 'Pat Baker', email: this.email,
          ...(typeof this.emailVerified === 'boolean' ? { email_verified: this.emailVerified } : {}),
          picture: { data: { url: 'https://platform-lookaside.fbsbx.com/platform/profilepic/', height: 50, width: 50, is_silhouette: false } },
        })
      case 'graph.facebook.com/me/accounts': return reply({ data: this.pages })
      case 'graph.facebook.com/me/permissions': return reply({ data: this.permissions.map(permission => ({ permission, status: 'granted' })) })
      case `graph.facebook.com/${this.user}/permissions`: return reply({ success: true })
      case 'graph.facebook.com/900':
        return params.get('fields')?.startsWith('instagram')
          ? reply({ instagram_business_account: { id: '7', username: 'flourhouse' } })
          : reply({ id: '900', name: 'Flour House', about: 'Small-batch bread', phone: '+16175550142', link: 'https://www.facebook.com/flourhouse', access_token: 'page-token', followers_count: 340, fan_count: 300 })
      case 'graph.facebook.com/900/photos': return reply({ id: '4242' })
      case 'graph.facebook.com/900/feed': return reply({ id: `900_${++this.next}` })
      case 'graph.facebook.com/900/messages': return reply({ recipient_id: '1', message_id: `m_out_${++this.next}` })
      case 'graph.facebook.com/600': return reply({ first_name: 'Sam', last_name: 'Lee' })
      case 'graph.facebook.com/700': return reply({ name: 'Ana Ruiz', username: 'ana' })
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
