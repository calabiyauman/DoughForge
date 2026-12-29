import { deliverOrderEmail, prepareOrderEmail, previewOrderEmail, type OrderEmails } from '@/lib/orderEmail/service'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { areaOfPage, isArea } from '@/lib/workspace/areas'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { cleanTitle, labelFor, MAX_CHAT_MESSAGES, MAX_SAVED_CHATS, MAX_TITLE_LENGTH } from './chats'
import type { Creative } from './creative'
import { chatFailure, TEMPORARY_PROBLEM } from './failure'
import { chatStream, fields, invalid, items, json, publicThread, threadId, threadList, userText } from './protocol'
import { answer, type Model } from './responses'
import { resolveContext } from './scope'
import {
  advance, auditRecord, isConfirming, limitMessage, livePending, message, newThread, ownerOf, pastChanges, pendingAction,
  retirePending, withDecision,
  type AssistantState, type AuditOutcome, type Message, type Owner, type Thread,
} from './state'
import { executeProposal, proposalCustomer, proposalEmail, type ToolContext } from './tools'

export interface AssistantDependencies {
  actor: () => Promise<WorkspaceActor | null>
  workspace: () => Promise<WorkspaceStore>
  state: () => Promise<AssistantState>
  orderEmails: () => Promise<OrderEmails>
  enabled: () => boolean
  model: () => Model
  creative?: () => Creative
}

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader()
  if (!reader) invalid()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let body = ''
  let bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > 16_384) {
        await reader.cancel()
        invalid()
      }
      body += decoder.decode(value, { stream: true })
    }
    return JSON.parse(body + decoder.decode())
  } catch {
    invalid()
  }
}

async function load(state: AssistantState, owner: Owner, id: unknown) {
  const thread = await state.load(owner, threadId(id))
  if (!thread || thread.expiresAt.getTime() <= Date.now()) throw new WorkspaceNotFoundError()
  return thread
}

type Context = () => Promise<ToolContext>

const KEPT_IMAGES = 4

// Keeps the latest plan and the newest few images, so a chat stays a sensible size.
function trimmed(messages: Message[], next: Message): Message[] {
  let images = next.image ? 1 : 0
  return [...messages].reverse().map(entry => {
    if (!entry.image && !entry.plan) return entry
    const { image, plan, ...rest } = entry
    const keepImage = image && ++images <= KEPT_IMAGES
    return { ...rest, ...(keepImage && { image }), ...(plan && !next.plan && { plan }) }
  }).reverse()
}

async function actions(
  raw: unknown, state: AssistantState, current: ToolContext, context: Context, orderEmails: () => Promise<OrderEmails>
) {
  const { membership, store, actor } = current
  const owner = ownerOf(membership)
  const { type } = raw as { type?: unknown }
  if (type === 'delete-all') {
    fields(raw, ['type'])
    await state.removeAll(owner)
    return json({ ok: true })
  }
  if (type === 'organize') {
    const { threadId: id, area, pinned } = fields(raw, ['type', 'threadId', 'area', 'pinned'])
    const changes = isArea(area) && pinned === undefined ? { area, areaChosen: true }
      : typeof pinned === 'boolean' && area === undefined ? { pinned } : invalid()
    if (!await state.change(owner, threadId(id), changes)) throw new WorkspaceNotFoundError()
    return json({ ok: true })
  }
  const body = fields(raw, ['type', 'threadId', 'id', 'email'])
  if (body.email !== undefined && body.type !== 'confirm') invalid()
  if (body.type !== 'list' && body.type !== 'confirm' && body.type !== 'dismiss') invalid()
  const thread = await load(state, owner, body.threadId)
  // A proposal that expired or was made under another role is only history.
  const pending = livePending(thread, owner.scope)
  if (body.type === 'list') {
    const history = pastChanges(thread, owner.scope)
    const images = thread.messages.flatMap(({ id, image }) => image ? [{ id, caption: image.caption, src: `data:${image.type};base64,${image.data}` }] : [])
    const gallery = images.length ? { images } : {}
    if (!pending) return json({ actions: [], history, ...gallery })
    const customer = await proposalCustomer(current, pending.proposal)
    const target = await proposalEmail(current, pending.proposal)
    return json({ actions: [{
      id: pending.id, expiresAt: pending.expiresAt.toISOString(), preview: pending.proposal.preview,
      ...(customer && { customer }),
      ...(target && { email: await previewOrderEmail(store, actor, await orderEmails(), target) }),
    }], history, ...gallery })
  }
  if (!pending || body.id !== pending.id) throw new WorkspaceNotFoundError()
  const dismiss = body.type === 'dismiss'
  // The browser sends back only the fingerprint of the email it showed. Check it
  // before anything is saved. Without one, nothing is sent.
  const emails = body.email === undefined ? null : await orderEmails()
  const target = emails && await proposalEmail(current, pending.proposal)
  if (emails && !target) invalid()
  const email = emails && target && await prepareOrderEmail(store, actor, emails, target, body.email)
  const audit = {
    id: pending.id, kind: pending.proposal.kind, summary: pending.proposal.summary, at: new Date(),
    result: dismiss ? 'dismissed' as const : 'claimed' as const,
  }
  // Consume the proposal BEFORE dispatch. Only one worker can claim this revision.
  // Never restore a claim after an ambiguous failure or process interruption.
  const claimed = await advance(state, thread, { pending: null, audit: withDecision(thread, audit) }, true)
  const record = auditRecord(membership, pending.id, pending.proposal, dismiss ? 'declined' : 'confirming')
  if (dismiss) {
    await state.openAudit(record)
    return json({ ok: true })
  }
  let outcome: AuditOutcome = 'failed'
  let recorded = false
  try {
    // No durable record, no change.
    await state.openAudit(record)
    recorded = true
    const current = await context()
    if (pending.expiresAt.getTime() <= Date.now()) throw new WorkspaceNotFoundError()
    outcome = 'uncertain'
    await executeProposal(current, pending.proposal)
    outcome = 'confirmed'
  } catch (error) {
    // Our own errors are raised before a write. Anything else may have happened during one.
    if (error instanceof WorkspaceError) outcome = 'failed'
    throw error
  } finally {
    // The record already says "confirming". Losing this update must not hide whether the change was saved.
    if (recorded) await state.closeAudit(record, outcome).catch(() => console.error('Assistant decision outcome was not recorded.'))
    // The decision is made. Losing its line in the chat must not hide whether the change was saved.
    await advance(state, claimed, {
      audit: withDecision(thread, { ...audit, result: outcome === 'confirmed' ? 'applied' : outcome === 'uncertain' ? 'uncertain' : 'failed' }),
    }).catch(() => console.error('A decision was not added to its chat.'))
  }
  return json({ ok: true, ...(emails && email && { email: await deliverOrderEmail(emails, email) }) })
}

async function chat(
  request: Request, raw: unknown, state: AssistantState, { membership }: ToolContext, context: Context, model: () => Model
) {
  const owner = ownerOf(membership)
  // Metadata is never forwarded. There is no client-selected history, tool output,
  // model, previous_response_id, document, role, tenant or action on this surface.
  const { type, params } = fields(raw, ['type', 'params', 'metadata'])
  if (type === 'threads.list') return json(threadList(await state.list(owner), fields(params ?? {}, ['limit', 'after', 'order'])))
  if (type === 'threads.update') {
    const { thread_id, title: wanted } = fields(params, ['thread_id', 'title'])
    const title = cleanTitle(wanted)
    if (!title) return json({ error: `Use a name of 1 to ${MAX_TITLE_LENGTH} characters.` }, 422)
    if (!await state.change(owner, threadId(thread_id), { title })) throw new WorkspaceNotFoundError()
    return json(publicThread(await load(state, owner, thread_id)))
  }
  if (type === 'threads.delete') {
    if (!await state.remove(owner, threadId(fields(params, ['thread_id']).thread_id))) throw new WorkspaceNotFoundError()
    return json({})
  }
  if (type === 'threads.get_by_id' || type === 'items.list') {
    const page = fields(params, ['thread_id', 'limit', 'after', 'order'])
    const thread = await load(state, owner, page.thread_id)
    return json(type === 'threads.get_by_id' ? publicThread(thread) : items(thread, page))
  }
  const created = type === 'threads.create'
  if (!created && type !== 'threads.add_user_message') invalid()
  const { input, thread_id } = fields(params, created ? ['input'] : ['input', 'thread_id'])
  const user = message('user', userText(input))
  const page = areaOfPage(request.headers.get('x-assistant-page') ?? '')
  const thread: Thread = created ? newThread(owner, user.text, page) : await load(state, owner, thread_id)
  if (isConfirming(thread)) return json({ error: 'A change in this chat is still being saved. Wait a moment, then send your message again.' }, 422)
  if (thread.messages.length + 2 > MAX_CHAT_MESSAGES) {
    return json({ error: 'This chat is full. Start a new one to keep going. This one stays in your chats.' }, 422)
  }
  if (created && (await state.list(owner)).length >= MAX_SAVED_CHATS) {
    return json({ error: `You have ${MAX_SAVED_CHATS} saved chats, which is the most we keep. Delete some you don’t need, then start a new one.` }, 422)
  }
  const allowed = await state.takeTurn(owner)
  if (allowed !== 'ok') return json({ error: limitMessage(allowed) }, 429)
  if (created) await state.create(thread)
  return chatStream(request, thread, user, created, async signal => {
    const messages = [...thread.messages, user]
    const result = await answer(model(), context, messages, signal, tokens =>
      state.addUsage(owner.bakeryId, tokens).catch(() => console.error('Assistant token use was not recorded.')))
    await context()
    signal.throwIfAborted()
    const assistant: Message = { ...message('assistant', result.text), ...(result.image && { image: result.image }), ...(result.plan && { plan: result.plan }) }
    await advance(state, thread, {
      messages: [...trimmed(messages, assistant), assistant], audit: retirePending(thread),
      pending: result.proposal ? pendingAction(result.proposal, owner.scope) : null,
    })
    // The first answer names the area. After that, only a chat still under General gets one.
    if (!thread.messages.length || thread.area === 'general') {
      await state.label(owner, thread._id, labelFor(thread.area, result.used)).catch(() => console.error('A chat’s label was not saved.'))
    }
    return assistant
  }, error => chatFailure(error, membership.role))
}

export async function handleAssistant(request: Request, endpoint: 'chat' | 'actions', deps: AssistantDependencies) {
  try {
    const site = request.headers.get('sec-fetch-site')
    if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin ||
        (site && site !== 'same-origin') ||
        request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      throw new WorkspaceForbiddenError()
    }
    const actor = await deps.actor()
    if (!actor?.userId) throw new WorkspaceAuthError()
    if (!deps.enabled()) return json({ error: 'The assistant is turned off for now. Try again later.' }, 503)
    const store = await deps.workspace()
    const creative = deps.creative?.()
    const context = async (): Promise<ToolContext> => {
      const resolved = await resolveContext(store, actor, request.headers.get('x-assistant-scope'))
      return creative ? { ...resolved, creative } : resolved
    }
    const current = await context()
    const raw = await readBody(request)
    if (endpoint === 'actions' && fields(raw, ['type', 'threadId', 'id', 'email', 'area', 'pinned']).type === 'check') {
      fields(raw, ['type'])
      return json({ ok: true })
    }
    const state = await deps.state()
    return endpoint === 'actions'
      ? await actions(raw, state, current, context, deps.orderEmails)
      : await chat(request, raw, state, current, context, deps.model)
  } catch (error) {
    // Never log or reflect private request data, tool errors, or provider bodies.
    const status = error instanceof WorkspaceError ? error.status : 503
    if (endpoint === 'chat' && status === 404) return json({ error: 'This chat was deleted or has expired. Start a new one to continue.' }, status)
    if (status === 503) {
      return json({ error: endpoint === 'chat' ? TEMPORARY_PROBLEM : 'The assistant has a temporary problem. Check your workspace, then try again in a few minutes.' }, status)
    }
    if (status === 409) return json({ error: 'Something changed in another window, so this wasn’t saved. Open the chat again to see the latest.' }, status)
    if (status !== 400) return json({ error: 'Assistant request unavailable. Refresh your workspace.' }, status)
    return json({ error: endpoint === 'chat' ? 'Check your message. Use short plain text without contact details or secrets.'
      : 'This change wasn’t saved because something changed since the preview. Ask for a fresh preview.' }, status)
  }
}
