import { siteOwner } from '@/lib/admin/access'
import { isSameOrigin, readSmallJson } from '@/lib/admin/request'
import { isEmailAddress } from '@/lib/orderEmail/config'
import { WorkspaceError } from '@/lib/workspace/errors'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { adminInboxConfig } from './config'
import { cleanLine } from './plainText'
import { inboxClient, InboxError, isId, type InboxClient } from './resend'
import type { InboxSends } from './sends'
import {
  failureMessage, FOLDERS, MAX_BODY, MAX_RECIPIENTS, MAX_SEARCH, MAX_SUBJECT, sendMessage, THREAD_ACTIONS,
  type InboxFailure, type SendOutcome, type SendReply,
} from './types'

type Env = Record<string, string | undefined>
export type InboxDependencies = {
  env: Env
  actor: () => Promise<WorkspaceActor | null>
  sends: () => Promise<InboxSends>
  request?: typeof fetch
}

const PRIVATE = {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
}
const MAX_REQUEST = 150_000

class BadRequest extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

// The class name only: an error's message can quote the data it was given.
function logProblem(what: string, error: unknown) {
  console.error(`${what}:`, error instanceof Error ? error.name : 'unknown error')
}

// Anyone we can't confirm as the site owner gets the same answer as a page that doesn't exist.
async function ownsInbox({ env, actor }: InboxDependencies): Promise<boolean> {
  try {
    return await siteOwner(actor, env) !== null
  } catch (error) {
    logProblem('The inbox couldn’t check who is signed in', error)
    return false
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE })
}

function failureStatus(failure: InboxFailure): number {
  switch (failure) {
    case 'not-found': return 404
    case 'rejected': return 400
    case 'daily-limit':
    case 'monthly-limit':
    case 'busy':
    case 'own-limit': return 429
    case 'bad-key':
    case 'no-inbox':
    case 'too-large':
    case 'unavailable':
    case 'no-record': return 503
    default: {
      const exhaustive: never = failure
      throw exhaustive
    }
  }
}

async function readChange(request: Request): Promise<Record<string, unknown>> {
  if (!isSameOrigin(request)) throw new BadRequest('Use the inbox page on the DoughForge website.', 403)
  const body = await readSmallJson(request, MAX_REQUEST)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequest('That request couldn’t be read.')
  return body as Record<string, unknown>
}
function requireId(value: unknown): string {
  if (!isId(value)) throw new InboxError('not-found')
  return value
}

function cursor(request: Request): string | null {
  const after = new URL(request.url).searchParams.get('after')
  return after === null ? null : requireId(after)
}

function parseText(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').trimEnd() : ''
  if (!text.trim()) throw new BadRequest('Write a message first.')
  if (text.length > MAX_BODY) throw new BadRequest(`Keep the message to ${MAX_BODY.toLocaleString('en-US')} characters or fewer.`)
  return text
}

// Refuses line breaks and hidden characters rather than removing them, so what's sent is what was typed.
function parseNew({ to, subject, text }: Record<string, unknown>) {
  const addresses = typeof to === 'string' && to.length <= 4_000 ? to.split(/[,;]/).map((entry) => entry.replace(/^ +| +$/g, '')).filter(Boolean) : []
  const wrong = addresses.some((address) => !isEmailAddress(address))
  if (!addresses.length || wrong) throw new BadRequest('Enter plain email addresses, such as name@example.com, with commas between them.')
  const unique = [...new Map(addresses.map((address) => [address.toLowerCase(), address])).values()]
  if (unique.length > MAX_RECIPIENTS) throw new BadRequest(`Send to ${MAX_RECIPIENTS} addresses or fewer at a time.`)
  if (typeof subject !== 'string' || !subject.trim()) throw new BadRequest('Enter a subject.')
  if (subject.length > MAX_SUBJECT) throw new BadRequest(`Keep the subject to ${MAX_SUBJECT} characters or fewer.`)
  if (/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(subject)) throw new BadRequest('The subject has a line break or hidden character. Type it again.')
  return { to: unique, subject: subject.trim(), text: parseText(text) }
}

export function inboxHandlers(deps: InboxDependencies) {
  async function run(work: (client: InboxClient) => Promise<Response>): Promise<Response> {
    if (!await ownsInbox(deps)) return new Response('Not found', { status: 404, headers: PRIVATE })
    const config = adminInboxConfig(deps.env)
    if (config.state !== 'ready') return json({ error: 'The inbox isn’t set up, or it’s switched off. Reload the page.', code: 'not-set-up' }, 503)
    try {
      return await work(inboxClient(config, deps.request))
    } catch (error) {
      if (error instanceof BadRequest || error instanceof WorkspaceError) return json({ error: error.message, code: 'invalid' }, error.status)
      if (error instanceof InboxError) return json({ error: failureMessage(error.failure), code: error.failure }, failureStatus(error.failure))
      logProblem('An inbox request failed', error)
      return json({ error: 'Something went wrong. Reload the page and try again.', code: 'internal' }, 500)
    }
  }

  // Records the try first, so two clicks, two tabs or two servers can't both send it.
  async function deliver(sendId: string, retry: boolean, send: (key: string, firstTry: boolean) => Promise<SendOutcome>): Promise<SendOutcome> {
    let sends: InboxSends
    let attempt: number
    try {
      sends = await deps.sends()
      const started = await sends.begin(sendId, retry)
      if ('earlier' in started) return started.earlier
      attempt = started.attempt
    } catch (error) {
      logProblem('An inbox send wasn’t started', error)
      return retry ? { state: 'unknown', failure: 'no-record' } : { state: 'failed', failure: 'no-record' }
    }
    const allowed = await sends.takeTurn().catch((error) => {
      logProblem('The inbox sending limit couldn’t be checked', error)
      return null
    })
    let outcome: SendOutcome = allowed ? await send(`admin-inbox/${sendId}`, attempt === 1)
      : { state: 'failed', failure: allowed === null ? 'no-record' : 'own-limit' }
    // This try failed, but the one before it may have worked.
    if (outcome.state === 'failed' && attempt > 1) outcome = { ...outcome, state: 'unknown' }
    // Losing this update leaves "sending", which later reads as unknown.
    await sends.finish(sendId, attempt, outcome).catch((error) => logProblem('An inbox send result wasn’t recorded', error))
    return outcome
  }

  return {
    list: (request: Request) => run(async (client) => {
      const query = new URL(request.url).searchParams
      const folder = FOLDERS.find((name) => name === (query.get('folder') ?? 'inbox'))
      if (!folder) throw new BadRequest('Choose a folder.')
      const search = cleanLine(query.get('q'), MAX_SEARCH + 1)
      if (search.length > MAX_SEARCH || search.split(' ').length > 32) throw new BadRequest('Search for fewer words.')
      return json(await client.list({ folder, search, after: cursor(request) }))
    }),
    thread: (request: Request, threadId: string) => run(async (client) => json(await client.thread(requireId(threadId), cursor(request)))),
    update: (request: Request, threadId: string) => run(async (client) => {
      const body = await readChange(request)
      const action = THREAD_ACTIONS.find((name) => name === body.action)
      if (!action) throw new BadRequest('Choose what to do with this conversation.')
      return json(await client.update(requireId(threadId), action))
    }),
    send: (request: Request) => run(async (client) => {
      const body = await readChange(request)
      if (!isId(body.sendId)) throw new BadRequest('Reload the page and try again.')
      const retry = body.retry === true
      let outcome: SendOutcome
      if (body.kind === 'reply') {
        const reply = { threadId: requireId(body.threadId), emailId: requireId(body.emailId), text: parseText(body.text) }
        outcome = await deliver(body.sendId, retry, (key) => client.sendReply(reply, key))
      } else if (body.kind === 'new') {
        const email = parseNew(body)
        outcome = await deliver(body.sendId, retry, (key, firstTry) => client.sendNew(email, key, firstTry))
      } else throw new BadRequest('Reload the page and try again.')
      const reply: SendReply = { ...outcome, message: sendMessage(outcome) }
      return json(reply)
    }),
  }
}
