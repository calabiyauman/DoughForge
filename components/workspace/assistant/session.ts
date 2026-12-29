import { chatFromThread, MAX_SAVED_CHATS, type ChatSummary, type PastChange } from '@/lib/assistant/chats'
import type { EmailPreview, EmailStatus } from '@/lib/orderEmail/types'
import type { Area } from '@/lib/workspace/areas'

const chatUrl = '/api/workspace/assistant'
const messageOperations = new Set(['threads.create', 'threads.add_user_message'])
const chatOperations = new Set([...Array.from(messageOperations), 'threads.get_by_id', 'threads.list', 'items.list'])

export type PendingAction = { id: string; preview: string; expiresAt: string; customer?: string; email?: EmailPreview }
export type ShownImage = { id: string; caption: string; src: string }
type ActionResult = { actions: PendingAction[]; history?: PastChange[]; email?: EmailStatus; images?: ShownImage[] }

function isShownImage(value: unknown): value is ShownImage {
  if (!value || typeof value !== 'object') return false
  const { id, caption, src } = value as Record<string, unknown>
  return typeof id === 'string' && typeof caption === 'string' && typeof src === 'string'
    && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(src)
}
export type Decision = 'confirm' | 'dismiss'
export class RejectedAction extends Error {}
type ActionRequest =
  | { type: 'check' }
  | { type: 'list'; threadId: string }
  | { type: Decision; threadId: string; id: string; email?: string }
  | { type: 'organize'; threadId: string; area: Area } | { type: 'organize'; threadId: string; pinned: boolean }
  | { type: 'delete-all' }

function isEmailPreview(value: unknown): value is EmailPreview {
  if (!value || typeof value !== 'object' || !('available' in value)) return false
  const row = value as Record<string, unknown>
  return row.available === true
    ? [row.to, row.subject, row.text, row.fingerprint].every(part => typeof part === 'string') && (row.replyTo === null || typeof row.replyTo === 'string')
    : row.available === false && typeof row.message === 'string'
}

function isPendingAction(value: unknown): value is PendingAction {
  return !!value && typeof value === 'object'
    && 'id' in value && typeof value.id === 'string'
    && 'preview' in value && typeof value.preview === 'string'
    && (!('customer' in value) || typeof value.customer === 'string')
    && (!('email' in value) || isEmailPreview(value.email))
    && 'expiresAt' in value && typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt))
}

// onNotice gets the server's explanation when it refuses a message, and '' once one is accepted.
// If a reply fails after it started, the explanation arrives in the reply and ChatKit shows it.
export function createAssistantSession(scope: string, onDenied: () => void, onNotice: (message: string) => void, page = '') {
  const lifetime = new AbortController()
  const endpoint = new URL(chatUrl, window.location.origin).href

  async function send(request: Request) {
    const headers = new Headers(request.headers)
    headers.set('x-assistant-scope', scope)
    if (page) headers.set('x-assistant-page', page)
    headers.set('Content-Type', 'application/json')
    const response = await fetch(request, {
      headers,
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([lifetime.signal, request.signal]),
    })
    if ([401, 403].includes(response.status)) {
      if (!lifetime.signal.aborted) onDenied()
      throw new Error('Workspace access changed.')
    }
    return response
  }

  // The ChatKit frame never gets a transport to the confirmation endpoint.
  const chatFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    if (request.url !== endpoint || request.method !== 'POST') {
      throw new Error('Unexpected assistant request.')
    }
    const body = await request.clone().json()
    if (!chatOperations.has(body?.type)) throw new Error('Unsupported chat operation.')
    const response = await send(request)
    // ChatKit retries some failures by itself, so an accepted message clears the notice.
    if (response.ok && messageOperations.has(body.type)) onNotice('')
    if (!response.ok) {
      const refusal = await response.clone().json().catch(() => null)
      if (typeof refusal?.error === 'string' && !lifetime.signal.aborted) onNotice(refusal.error)
    }
    return response
  }

  async function actions(body: ActionRequest): Promise<ActionResult> {
    const response = await send(new Request(`${chatUrl}/actions`, {
      method: 'POST',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    }))
    const result = await response.json().catch(() => null)
    // The server uses these only when it refused the change before saving anything.
    if ([400, 409].includes(response.status) && typeof result?.error === 'string') throw new RejectedAction(result.error)
    // A check changes nothing, so the server's explanation is safe to show as it is.
    if (!response.ok && body.type === 'check' && typeof result?.error === 'string') throw new RejectedAction(result.error)
    if (!response.ok) throw new Error('Assistant action unavailable.')
    if (body.type === 'list') {
      if (Array.isArray(result?.actions) && result.actions.every(isPendingAction)) {
        return {
          actions: result.actions, history: Array.isArray(result.history) ? result.history : [],
          ...(Array.isArray(result.images) && { images: result.images.filter(isShownImage) }),
        }
      }
    } else if (result?.ok === true) return { actions: [], ...(typeof result.email?.message === 'string' && { email: result.email }) }
    throw new Error('Unexpected assistant response.')
  }

  // Our own chat list uses ChatKit's thread requests. The ChatKit frame isn't given them.
  async function threads(type: 'threads.list' | 'threads.update' | 'threads.delete', params: object) {
    const response = await send(new Request(chatUrl, {
      method: 'POST', body: JSON.stringify({ type, params }), signal: AbortSignal.timeout(30_000),
    }))
    const result = await response.json().catch(() => null)
    if (!response.ok) throw new RejectedAction(typeof result?.error === 'string' ? result.error : 'Your chats can’t be changed right now.')
    return result
  }

  return {
    api: { url: endpoint, fetch: chatFetch },
    actions,
    async chats(): Promise<ChatSummary[]> {
      const { data } = await threads('threads.list', { limit: MAX_SAVED_CHATS, order: 'desc' })
      return (data as unknown[]).map(chatFromThread).filter((chat): chat is ChatSummary => chat !== null)
    },
    rename: (id: string, title: string) => threads('threads.update', { thread_id: id, title }),
    remove: (id: string) => threads('threads.delete', { thread_id: id }),
    close: () => lifetime.abort(),
  }
}

export type AssistantSession = ReturnType<typeof createAssistantSession>
