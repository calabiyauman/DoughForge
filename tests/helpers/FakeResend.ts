import { randomUUID } from 'node:crypto'

// An in-memory stand-in for the parts of the Resend Inboxes API the site uses, following
// the request and response shapes in Resend's published OpenAPI file. It sends nothing.

type Folder = 'inbox' | 'sent' | 'archive' | 'spam' | 'trash'
export type FakeEmail = {
  id: string; direction: 'inbound' | 'outbound'; from: string; to: string[]; cc: string[]; bcc: string[]; reply_to: string[]
  subject: string | null; message_id: string | null; html: string | null; text: string | null
  attachments: Array<{ id: string; filename: string | null; size: number | null }>; read: boolean; received_at: string
}
type FakeThread = { id: string; subject: string | null; folder: Folder; emails: FakeEmail[] }
type Draft = { id: string; to: string[]; subject: string; text: string; sent: boolean }
type Call = { method: string; path: string; query: URLSearchParams; key: string | null; body: Record<string, unknown> | null }
// "drop" loses the connection before the request arrives, "drop-after" once it has been handled.
type Fault = Response | 'drop' | 'drop-after' | undefined

export function problem(status: number, name: string): Response {
  return Response.json({ statusCode: status, name, message: `Fake ${name}` }, { status })
}

export class FakeResend {
  readonly apiKey = 're_fake_full_access'
  readonly address = 'hello@example.test'
  readonly otherThread = randomUUID()
  threads: FakeThread[] = []
  drafts: Draft[] = []
  sent: Array<{ to: string[]; subject: string | null; text: string }> = []
  calls: Call[] = []
  fault: (call: Call) => Fault = () => undefined
  private readonly replies = new Map<string, { body: string; answer: unknown }>()
  private clock = Date.parse('2026-12-20T12:00:00Z')

  receive(email: Partial<FakeEmail> & { folder?: Folder; thread?: string } = {}): FakeThread {
    const { folder = 'inbox', thread: threadId, ...rest } = email
    const message = this.email({ direction: 'inbound', from: 'Ada Baker <ada@example.org>', to: [this.address], read: false, ...rest })
    const existing = this.threads.find(({ id }) => id === threadId)
    if (existing) {
      existing.emails.push(message)
      return existing
    }
    const thread: FakeThread = { id: randomUUID(), subject: message.subject, folder, emails: [message] }
    this.threads.push(thread)
    return thread
  }

  private email(values: Partial<FakeEmail>): FakeEmail {
    this.clock += 3_600_000
    return {
      id: randomUUID(), direction: 'inbound', from: '', to: [], cc: [], bcc: [], reply_to: [], subject: 'Hello', message_id: null, html: null, text: 'Hi there',
      attachments: [], read: true, received_at: new Date(this.clock).toISOString(), ...values,
    }
  }

  private send(to: string[], subject: string | null, text: string, thread?: FakeThread): string {
    const message = this.email({ direction: 'outbound', from: this.address, to, subject, text })
    this.sent.push({ to, subject, text })
    if (thread) thread.emails.push(message)
    else this.threads.push({ id: randomUUID(), subject, folder: 'sent', emails: [message] })
    return message.id
  }

  private list<T extends { id: string }>(items: T[], query: URLSearchParams, show: (item: T) => unknown): Response {
    const after = query.get('after')
    const start = after ? items.findIndex(({ id }) => id === after) + 1 : 0
    if (after && !start) return problem(404, 'not_found')
    const limit = Number(query.get('limit') ?? 20)
    if (!(limit >= 1 && limit <= 100)) return problem(422, 'validation_error')
    return Response.json({ object: 'list', has_more: items.length > start + limit, data: items.slice(start, start + limit).map(show) })
  }

  private summary({ id, subject, folder, emails }: FakeThread) {
    return { object: 'inbox_thread', id, subject, folder, labels: [], read: emails.every(({ read }) => read) }
  }

  private row(thread: FakeThread) {
    const last = thread.emails[thread.emails.length - 1]
    const { object: _object, ...summary } = this.summary(thread)
    return {
      ...summary, from: last.from, to: last.to, cc: last.cc, bcc: last.bcc, email_count: thread.emails.length,
      has_attachment: last.attachments.length > 0, has_draft: false, received_at: last.received_at,
    }
  }

  private route({ method, path, query, body }: Call): Response {
    const [, inboxes, inbox, group, threadId, emails, emailId, last] = path.split('/')
    if (inboxes !== 'inboxes') return problem(404, 'not_found')
    if (decodeURIComponent(inbox).toLowerCase() !== this.address) return problem(404, 'not_found')
    if (!group) {
      return Response.json({
        object: 'inbox', id: randomUUID(), name: 'Hello', email_address: this.address, domain_id: randomUUID(), receiving_address: null, from_name: null,
        unread: this.threads.filter((thread) => thread.folder === 'inbox' && thread.emails.some(({ read }) => !read)).length,
        drafts: this.drafts.filter(({ sent }) => !sent).length, last_received: null, created_at: '', updated_at: '',
      })
    }
    if (group === 'drafts') {
      if (!threadId) {
        const draft = { id: randomUUID(), to: body?.to as string[], subject: String(body?.subject), text: String(body?.text), sent: false }
        this.drafts.push(draft)
        return Response.json({ object: 'inbox_draft', id: draft.id }, { status: 201 })
      }
      const draft = this.drafts.find(({ id }) => id === threadId)
      if (!draft) return problem(404, 'not_found')
      if (draft.sent) return problem(409, 'conflict')
      if (method === 'DELETE') {
        this.drafts = this.drafts.filter((entry) => entry !== draft)
        return Response.json({ object: 'inbox_draft', id: draft.id, deleted: true })
      }
      draft.sent = true
      return Response.json({ id: this.send(draft.to, draft.subject, draft.text) })
    }
    if (!threadId || threadId === 'search') {
      const folders = (query.get('folders') ?? 'inbox').split(',')
      const words = (query.get('query') ?? '').toLowerCase().split(' ').filter(Boolean)
      const found = this.threads.filter((thread) => (folders.includes(thread.folder)
        || (folders.includes('sent') && thread.folder === 'inbox' && thread.emails.some(({ direction }) => direction === 'outbound')))
        && words.every((word) => JSON.stringify(thread.emails).toLowerCase().includes(word)))
      const active = (thread: FakeThread) => thread.emails[thread.emails.length - 1].received_at
      found.sort((a, b) => active(b).localeCompare(active(a)))
      return this.list(found, query, (thread) => ({ ...this.row(thread), ...(threadId && { matched_email_id: null }) }))
    }
    const thread = this.threads.find(({ id }) => id === threadId)
    if (!thread) return problem(404, 'not_found')
    if (emails === 'emails') {
      if (!emailId) return this.list(thread.emails, query, (email) => email)
      const email = thread.emails.find(({ id }) => id === emailId)
      if (!email || last !== 'reply' || method !== 'POST') return problem(404, 'not_found')
      const to = email.direction === 'outbound' ? email.to : email.reply_to.length ? email.reply_to : [email.from]
      return Response.json({ id: this.send(to, `Re: ${thread.subject}`, String(body?.text), thread) })
    }
    if (method === 'DELETE') {
      const deleted = thread.folder !== 'trash'
      thread.folder = 'trash'
      return Response.json({ object: 'inbox_thread', id: thread.id, deleted })
    }
    if (method === 'PATCH') {
      if (typeof body?.read === 'boolean') for (const email of thread.emails) email.read = body.read
      if (body?.folder) thread.folder = thread.emails.every(({ direction }) => direction === 'outbound') && body.folder === 'inbox' ? 'sent' : body.folder as Folder
    }
    return Response.json(this.summary(thread))
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const text = typeof init?.body === 'string' ? init.body : ''
    const key = headers.get('idempotency-key')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, key, body: text ? JSON.parse(text) : null }
    this.calls.push(call)
    if (url.origin !== 'https://api.resend.com') throw new TypeError(`Unexpected address ${url.origin}`)
    const fault = this.fault(call)
    if (fault === 'drop') throw new TypeError('fetch failed')
    if (fault instanceof Response) return fault
    if (headers.get('authorization') !== `Bearer ${this.apiKey}`) return problem(401, 'restricted_api_key')

    const stored = key ? this.replies.get(key) : undefined
    if (stored && stored.body !== `${url.pathname}${text}`) return problem(409, 'invalid_idempotent_request')
    let response = stored ? Response.json(stored.answer) : this.route(call)
    if (key && !stored && response.ok) {
      const answer = await response.json()
      this.replies.set(key, { body: `${url.pathname}${text}`, answer })
      response = Response.json(answer, { status: response.status })
    }
    if (fault === 'drop-after') throw new DOMException('The operation timed out.', 'TimeoutError')
    return response
  }
}
