import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { sortChats, type ChatSummary } from './chats'
import { unsafeChat } from './safety'
import type { Message, Thread } from './state'

export const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Origin' }
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privateHeaders })

export function invalid(): never {
  throw new WorkspaceValidationError(['Unsupported chat request.'])
}

export function fields(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) invalid()
  return value as Record<string, unknown>
}

export function threadId(id: unknown): string {
  if (typeof id !== 'string' || !/^thr_[a-f0-9-]{36}$/.test(id)) invalid()
  return id
}

export function userText(raw: unknown) {
  const input = fields(raw, ['content', 'attachments', 'quoted_text', 'inference_options'])
  // ChatKit sends an empty string for an unquoted message. Never accept actual quoted context.
  if ((input.quoted_text != null && input.quoted_text !== '') || !Array.isArray(input.attachments) || input.attachments.length ||
      !Array.isArray(input.content) || input.content.length !== 1) invalid()
  const options = fields(input.inference_options ?? {}, ['model', 'tool_choice'])
  if (options.model != null || options.tool_choice != null) invalid()
  const { type, text } = fields(input.content[0], ['type', 'text'])
  if (type !== 'input_text' || typeof text !== 'string' || !text.trim() || text.length > 2000 ||
      unsafeChat(text) || /[\u0000-\u0008\u000b-\u001f]/.test(text)) invalid()
  return text.trim()
}

export function item(thread: Thread, message: Message) {
  const base = { thread_id: thread._id, created_at: message.createdAt, id: message.id }
  return message.role === 'user'
    ? { ...base, type: 'user_message', content: [{ type: 'input_text', text: message.text }], attachments: [], inference_options: {} }
    : { ...base, type: 'assistant_message', content: [{ type: 'output_text', text: message.text, annotations: [] }] }
}

// Newest first unless asked otherwise, like ChatKit's own server.
function page<Row extends { id: string }>(newestFirst: Row[], { order, limit, after }: Record<string, unknown>) {
  if (order != null && order !== 'asc' && order !== 'desc') invalid()
  if (limit != null && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1)) invalid()
  const rows = order === 'asc' ? [...newestFirst].reverse() : newestFirst
  const start = after == null ? 0 : rows.findIndex(row => row.id === after) + 1
  if (after != null && !start) invalid()
  const data = rows.slice(start, start + (limit ?? rows.length))
  const has_more = start + data.length < rows.length
  return { data, has_more, after: has_more ? data[data.length - 1].id : null }
}

export function items(thread: Thread, options: Record<string, unknown> = { order: 'asc' }) {
  const { data, ...rest } = page([...thread.messages].reverse(), options)
  return { data: data.map(row => item(thread, row)), ...rest }
}

// ChatKit threads without their messages. Our own list reads the label and pin from metadata.
export function threadList(chats: ChatSummary[], options: Record<string, unknown>) {
  const { data, ...rest } = page(sortChats(chats), options)
  return {
    data: data.map(({ id, title, ...metadata }) => ({
      id, title, created_at: metadata.lastUsedAt, status: { type: 'active' }, allowed_image_domains: [], metadata,
      items: { data: [], has_more: false, after: null },
    })),
    ...rest,
  }
}

export function publicThread(thread: Thread) {
  return {
    id: thread._id, title: thread.title, created_at: thread.createdAt.toISOString(),
    status: { type: 'active' }, allowed_image_domains: [], items: items(thread),
  }
}

// Text-only subset of openai-chatkit's streaming protocol. Buffer model text until
// tool execution, output checks, reauthorization and the thread CAS all succeed.
export function chatStream(
  request: Request, thread: Thread, user: Message, created: boolean,
  respond: (signal: AbortSignal) => Promise<Message>, explain: (error: unknown) => string
) {
  const cancel = new AbortController()
  const signal = AbortSignal.any([request.signal, cancel.signal, AbortSignal.timeout(42_000)])
  const encoder = new TextEncoder()
  return new Response(new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        if (!cancel.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      }
      try {
        if (created) send({ type: 'thread.created', thread: publicThread(thread) })
        send({ type: 'thread.item.done', item: item(thread, user) })
        send({ type: 'stream_options', stream_options: { allow_cancel: true } })
        send({ type: 'progress_update', text: 'Checking your workspace…' })
        const assistant = await respond(signal)
        signal.throwIfAborted()
        const completed = item(thread, assistant)
        send({ type: 'thread.item.added', item: { ...completed, content: [] } })
        const update = (part: object) => send({
          type: 'thread.item.updated', item_id: assistant.id, update: { content_index: 0, ...part },
        })
        const content = completed.content[0]
        update({ type: 'assistant_message.content_part.added', content: { ...content, text: '' } })
        update({ type: 'assistant_message.content_part.text_delta', delta: assistant.text })
        update({ type: 'assistant_message.content_part.done', content })
        send({ type: 'thread.item.done', item: completed })
      } catch (error) {
        send({ type: 'error', code: 'custom', message: explain(error), allow_retry: false })
      } finally {
        if (!cancel.signal.aborted) controller.close()
      }
    },
    cancel() { cancel.abort() },
  }), { headers: { ...privateHeaders, 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' } })
}
