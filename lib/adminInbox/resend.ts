import { cleanBody, cleanLine, htmlToText } from './plainText'
import {
  FOLDERS, type Folder, type InboxFailure, type InboxMessage, type SendOutcome, type Thread, type ThreadAction, type ThreadList, type ThreadRow, type ThreadState,
} from './types'

const TIMEOUT = 10_000
const MAX_RESPONSE = 20_000_000
const LIST_SIZE = 25
// With the text limit in plainText.ts, a page of messages stays under Vercel's 4.5 MB response limit.
const MESSAGE_SIZE = 25
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function isId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export class InboxError extends Error {
  // "certain" means Resend definitely didn't do what was asked.
  constructor(readonly failure: InboxFailure, readonly certain = true) {
    super(failure)
    this.name = 'InboxError'
  }
}

type Fields = Record<string, unknown>

function fields(value: unknown): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InboxError('unavailable', false)
  return value as Fields
}

function rows(value: unknown): Fields[] {
  const { data } = fields(value)
  if (!Array.isArray(data)) throw new InboxError('unavailable', false)
  return data.map(fields)
}

function id(value: unknown): string {
  if (!isId(value)) throw new InboxError('unavailable', false)
  return value
}

function lines(value: unknown): string[] {
  return Array.isArray(value) ? value.slice(0, 50).map((entry) => cleanLine(entry)).filter(Boolean) : []
}

function threadState(value: unknown): ThreadState {
  const { folder, read } = fields(value)
  const known = FOLDERS.find((name) => name === folder)
  if (!known) throw new InboxError('unavailable', false)
  return { folder: known, read: read === true }
}

function threadRow(row: Fields): ThreadRow {
  return {
    id: id(row.id), subject: cleanLine(row.subject), from: cleanLine(row.from), to: lines(row.to),
    emailCount: Number.isInteger(row.email_count) ? row.email_count as number : 1,
    hasAttachment: row.has_attachment === true, read: row.read === true, receivedAt: cleanLine(row.received_at, 40),
  }
}

function bareAddress(value: string): string {
  return (/<([^<>]+)>$/.exec(value)?.[1] ?? value).trim().toLowerCase()
}

function message(row: Fields): InboxMessage {
  const direction = row.direction === 'outbound' ? 'outbound' : 'inbound'
  const from = cleanLine(row.from)
  const to = lines(row.to)
  const chosen = lines(row.reply_to)
  const plain = typeof row.text === 'string' && row.text.trim() ? row.text : null
  const { text, shortened } = plain !== null ? cleanBody(plain) : htmlToText(typeof row.html === 'string' ? row.html : '')
  return {
    id: id(row.id), direction, from, to, cc: lines(row.cc), text, shortened,
    fromHtml: plain === null && typeof row.html === 'string' && !!row.html.trim(),
    // The same choice Resend documents for its reply endpoint.
    replyTo: direction === 'outbound' ? to : chosen.length ? chosen : [from],
    replyDiffers: direction === 'inbound' && chosen.some((entry) => bareAddress(entry) !== bareAddress(from)),
    attachments: Array.isArray(row.attachments) ? row.attachments.slice(0, 100).map(fields).map((file) => ({
      name: cleanLine(file.filename, 200) || 'Unnamed file', size: typeof file.size === 'number' && file.size >= 0 ? file.size : null,
    })) : [],
    receivedAt: cleanLine(row.received_at, 40),
  }
}

async function readBody(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_RESPONSE) {
      await reader.cancel()
      throw new InboxError('too-large', false)
    }
    chunks.push(value)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function refusal(response: Response): Promise<InboxError> {
  const { status } = response
  if (status === 401 || status === 403) return new InboxError('bad-key')
  if (status === 404) return new InboxError('not-found')
  if (status === 429) {
    const body = await readBody(response).catch(() => null)
    const name = body && typeof body === 'object' && 'name' in body ? body.name : ''
    return new InboxError(name === 'daily_quota_exceeded' ? 'daily-limit' : name === 'monthly_quota_exceeded' ? 'monthly-limit' : 'busy')
  }
  // 408 and 409 can mean an earlier copy of this request was already handled.
  if (status >= 400 && status < 500 && status !== 408 && status !== 409) return new InboxError('rejected')
  return new InboxError('unavailable', false)
}

export interface InboxClient {
  list(options: { folder: Folder; search: string; after: string | null }): Promise<ThreadList>
  thread(threadId: string, after: string | null): Promise<Thread>
  update(threadId: string, action: ThreadAction): Promise<ThreadState>
  // These never throw. "failed" means it definitely wasn't sent by this try.
  sendNew(email: { to: string[]; subject: string; text: string }, key: string, firstTry: boolean): Promise<SendOutcome>
  sendReply(reply: { threadId: string; emailId: string; text: string }, key: string): Promise<SendOutcome>
}

// Every address starts with the one configured inbox, so Resend refuses anything from another one.
export function inboxClient({ apiKey, address }: { apiKey: string; address: string }, request: typeof fetch = fetch): InboxClient {
  const root = `https://api.resend.com/inboxes/${encodeURIComponent(address)}`

  async function call(path: string, { method = 'GET', body, key }: { method?: string; body?: Fields; key?: string } = {}): Promise<unknown> {
    try {
      const response = await request(`${root}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`, ...(body && { 'Content-Type': 'application/json' }), ...(key && { 'Idempotency-Key': key }),
        },
        body: body && JSON.stringify(body),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT),
      })
      if (!response.ok) throw await refusal(response)
      return await readBody(response)
    } catch (error) {
      // A timeout or dropped connection can happen after Resend took the request.
      throw error instanceof InboxError ? error : new InboxError('unavailable', false)
    }
  }

  async function send(path: string, key: string, body?: Fields): Promise<SendOutcome> {
    try {
      id(fields(await call(path, { method: 'POST', body, key })).id)
      return { state: 'sent', failure: null }
    } catch (error) {
      return error instanceof InboxError && error.certain ? { state: 'failed', failure: error.failure } : { state: 'unknown', failure: null }
    }
  }

  // The inbox itself, to tell a wrong address apart from an empty folder.
  async function unread(): Promise<number> {
    const inbox = fields(await call('').catch((error) => {
      throw error instanceof InboxError && error.failure === 'not-found' ? new InboxError('no-inbox') : error
    }))
    if (cleanLine(inbox.email_address).toLowerCase() !== address) throw new InboxError('no-inbox')
    return Number.isInteger(inbox.unread) ? inbox.unread as number : 0
  }

  return {
    async list({ folder, search, after }) {
      const query = new URLSearchParams({ folders: folder, limit: String(LIST_SIZE), ...(search && { query: search }), ...(after && { after }) })
      const page = call(`/threads${search ? '/search' : ''}?${query}`)
      // Marks the failure as handled while the inbox check, which explains more, goes first.
      page.catch(() => undefined)
      const count = await unread()
      const list = await page
      return { unread: count, threads: rows(list).map(threadRow), hasMore: fields(list).has_more === true }
    },
    async thread(threadId, after) {
      const query = new URLSearchParams({ limit: String(MESSAGE_SIZE), ...(after && { after }) })
      const [summary, emails] = await Promise.all([call(`/threads/${threadId}`), call(`/threads/${threadId}/emails?${query}`)])
      return {
        ...threadState(summary), id: threadId, subject: cleanLine(fields(summary).subject),
        messages: rows(emails).map(message), hasMore: fields(emails).has_more === true,
      }
    },
    async update(threadId, action) {
      const path = `/threads/${threadId}`
      switch (action) {
        case 'read':
        case 'unread':
          return threadState(await call(path, { method: 'PATCH', body: { read: action === 'read' } }))
        case 'inbox':
        case 'archive':
        case 'spam':
          return threadState(await call(path, { method: 'PATCH', body: { folder: action } }))
        case 'trash':
          await call(path, { method: 'DELETE' })
          return { folder: 'trash', read: true }
        default: {
          const exhaustive: never = action
          throw exhaustive
        }
      }
    },
    // Resend sends a new email in two steps. Nothing goes out until the second one.
    async sendNew(email, key, firstTry) {
      let draft: string
      try {
        draft = id(fields(await call('/drafts', { method: 'POST', body: email, key: `${key}/draft` })).id)
      } catch (error) {
        return { state: 'failed', failure: error instanceof InboxError ? error.failure : 'unavailable' }
      }
      const outcome = await send(`/drafts/${draft}/send`, `${key}/send`)
      // A later try needs the same draft, so only a first try that definitely failed is cleaned up.
      if (outcome.state === 'failed' && firstTry) await call(`/drafts/${draft}`, { method: 'DELETE' }).catch(() => undefined)
      return outcome
    },
    sendReply: ({ threadId, emailId, text }, key) => send(`/threads/${threadId}/emails/${emailId}/reply`, key, { text }),
  }
}
