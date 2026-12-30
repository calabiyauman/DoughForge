import { conversationView, listInbox } from './inbox'
import type { Social } from './posts'
import type { ConversationView, MessageView } from './rules'

export interface LiveInbox {
  conversations: ConversationView[]
  more: boolean
  page: number
  conversation?: ConversationView
  messages?: MessageView[]
  removed?: string[]
  gone?: boolean
}

function knownIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= 400).slice(0, 500)
}

function messageView(line: { _id: string; from: MessageView['from']; text: string; at: Date }): MessageView {
  return { id: line._id, from: line.from, text: line.text, at: line.at.toISOString() }
}

// Fresh list plus any new or unsent lines in the open thread. Does not reload older pages.
export async function liveInbox(social: Social, input: Record<string, unknown> = {}): Promise<LiveInbox> {
  const listed = await listInbox(social, 0)
  const id = typeof input.id === 'string' ? input.id : ''
  if (!id) return listed
  let chat = await social.store.conversation(social.bakeryId, id)
  if (!chat) return { ...listed, gone: true }
  if (chat.unread) {
    await social.store.updateConversation(social.bakeryId, chat._id, { unread: false })
    chat = { ...chat, unread: false }
  }
  const known = knownIds(input.known)
  const have = new Set((await social.store.knownMessages(social.bakeryId, chat._id, known)).map(line => line._id))
  const recent = await social.store.recentMessages(social.bakeryId, chat._id, 50)
  return {
    ...listed,
    conversations: listed.conversations.map(entry => entry.id === chat._id ? conversationView(chat) : entry),
    conversation: conversationView(chat),
    messages: recent.filter(line => !known.includes(line._id)).map(messageView),
    removed: known.filter(entry => !have.has(entry)),
  }
}
