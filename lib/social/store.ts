import type { Db } from 'mongodb'

export type Channel = 'messenger' | 'instagram'

export interface FacebookPost {
  _id: string
  bakeryId: string
  pageId: string
  // Empty while the post is being sent.
  postId: string
  message: string
  photoId: string
  campaignId: string
  scheduledFor: Date | null
  approvedBy: string
  createdAt: Date
}

export interface Conversation {
  _id: string
  bakeryId: string
  pageId: string
  channel: Channel
  customerId: string
  name: string
  lastText: string
  lastAt: Date
  // The customer's latest message starts Meta's 24-hour reply window.
  customerAt: Date
  unread: boolean
  // The owner took over, so DoughForge stops suggesting replies.
  manual: boolean
  requestId: string
  paymentLink: string
  // Meta conversation ID, used only to fetch later message pages.
  graphId?: string
  // Graph `after` cursor for older messages. Empty when Meta has no further page.
  messagesAfter?: string
}

export interface InboxMessage {
  _id: string
  bakeryId: string
  conversationId: string
  from: 'customer' | 'bakery'
  text: string
  at: Date
  sentBy: string
}

export interface InboxPulse {
  _id: string
  bakeryId: string
  seq: number
  at: Date
}

export type SocialStore = ReturnType<typeof socialStore>

export const SOCIAL_COLLECTIONS = ['facebookPosts', 'inboxConversations', 'inboxMessages', 'inboxSends', 'inboxPulses'] as const

export async function ensureSocialIndexes(db: Db) {
  await Promise.all([
    db.collection('facebookPosts').createIndex({ bakeryId: 1, createdAt: -1 }),
    db.collection('inboxConversations').createIndex({ bakeryId: 1, lastAt: -1 }),
    db.collection('inboxMessages').createIndex({ bakeryId: 1, conversationId: 1, at: -1 }),
    db.collection('inboxSends').createIndex({ bakeryId: 1 }),
    db.collection('inboxSends').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('inboxPulses').createIndex({ bakeryId: 1 }),
  ])
}

const duplicate = (error: unknown) => (error as { code?: number })?.code === 11000

async function once(work: Promise<unknown>): Promise<boolean> {
  try {
    await work
    return true
  } catch (error) {
    if (duplicate(error)) return false
    throw error
  }
}

export function conversationKey(bakeryId: string, channel: Channel, customerId: string): string {
  return `${bakeryId}:${channel}:${customerId}`
}

export function socialStore(db: Db) {
  const posts = db.collection<FacebookPost>('facebookPosts')
  const conversations = db.collection<Conversation>('inboxConversations')
  const messages = db.collection<InboxMessage>('inboxMessages')
  const sends = db.collection<{ _id: string; bakeryId: string; expiresAt: Date }>('inboxSends')
  const pulses = db.collection<InboxPulse>('inboxPulses')

  async function bump(bakeryId: string) {
    await pulses.updateOne({ _id: bakeryId }, { $inc: { seq: 1 }, $set: { bakeryId, at: new Date() } }, { upsert: true })
  }

  return {
    claimPost: (post: FacebookPost) => once(posts.insertOne(post)),
    post: (bakeryId: string, _id: string) => posts.findOne({ _id, bakeryId }),
    posts: (bakeryId: string, limit = 50) => posts.find({ bakeryId, postId: { $ne: '' } }).sort({ createdAt: -1 }).limit(limit).toArray(),
    async updatePost(bakeryId: string, _id: string, change: Partial<FacebookPost>) {
      await posts.updateOne({ _id, bakeryId }, { $set: change })
    },
    async removePost(bakeryId: string, _id: string) {
      await posts.deleteOne({ _id, bakeryId })
    },

    conversations: (bakeryId: string, skip = 0, limit = 25) => conversations.find({ bakeryId }).sort({ lastAt: -1 }).skip(skip).limit(limit).toArray(),
    conversationCount: (bakeryId: string) => conversations.countDocuments({ bakeryId }),
    conversation: (bakeryId: string, _id: string) => conversations.findOne({ _id, bakeryId }),
    unread: (bakeryId: string) => conversations.countDocuments({ bakeryId, unread: true }),
    async updateConversation(bakeryId: string, _id: string, change: Partial<Conversation>) {
      await conversations.updateOne({ _id, bakeryId }, { $set: change })
    },
    async claimOrder(bakeryId: string, _id: string, requestId: string) {
      return (await conversations.updateOne({ _id, bakeryId, requestId: '' }, { $set: { requestId } })).matchedCount === 1
    },
    threadCount: (bakeryId: string, conversationId: string) => messages.countDocuments({ bakeryId, conversationId }),
    async thread(bakeryId: string, conversationId: string, limit = 25, skip = 0) {
      return (await messages.find({ bakeryId, conversationId }).sort({ at: -1 }).skip(skip).limit(limit).toArray()).reverse()
    },
    // Meta may deliver the same message twice, so the message ID decides.
    async receive(input: { bakeryId: string; pageId: string; channel: Channel; customerId: string; mid: string; from: InboxMessage['from']; text: string; at: Date; sentBy?: string; imported?: boolean; name?: string }) {
      const { bakeryId, pageId, channel, customerId, mid, from, text, at, sentBy = '', imported = false, name = '' } = input
      const conversationId = conversationKey(bakeryId, channel, customerId)
      const existing = await conversations.findOne({ _id: conversationId, bakeryId })
      // Only a customer can start a conversation here, unless this is earlier history.
      if (!existing && from === 'bakery' && !imported) return false
      const _id = `${bakeryId}:${mid}`
      if (!await once(messages.insertOne({ _id, bakeryId, conversationId, from, text, at, sentBy }))) {
        if (sentBy) await messages.updateOne({ _id, bakeryId }, { $set: { sentBy } })
        return false
      }
      const unread = !imported && from === 'customer'
      const fresh = { lastText: text.slice(0, 200), lastAt: at, unread, ...(from === 'customer' ? { customerAt: at } : {}) }
      if (!existing) {
        const created = await once(conversations.insertOne({
          _id: conversationId, bakeryId, pageId, channel, customerId, name: name.slice(0, 120), lastText: fresh.lastText, lastAt: at,
          customerAt: from === 'customer' ? at : new Date(0),
          unread, manual: false, requestId: '', paymentLink: '',
        }))
        if (created) {
          await bump(bakeryId)
          return true
        }
      }
      if (name && !existing?.name) await conversations.updateOne({ _id: conversationId, bakeryId, name: '' }, { $set: { name: name.slice(0, 120) } })
      await conversations.updateOne({ _id: conversationId, bakeryId, lastAt: { $lte: at } }, { $set: fresh })
      if (from === 'customer') await conversations.updateOne({ _id: conversationId, bakeryId, customerAt: { $lt: at } }, { $set: { customerAt: at } })
      await bump(bakeryId)
      return true
    },
    // A customer unsent a message.
    async forgetMessage(bakeryId: string, conversationId: string, mid: string) {
      const gone = await messages.deleteOne({ _id: `${bakeryId}:${mid}`, bakeryId, conversationId })
      if (!gone.deletedCount) return
      const [latest] = await messages.find({ bakeryId, conversationId }).sort({ at: -1 }).limit(1).toArray()
      if (!latest) await conversations.deleteOne({ _id: conversationId, bakeryId })
      else await conversations.updateOne({ _id: conversationId, bakeryId }, { $set: { lastText: latest.text.slice(0, 200), lastAt: latest.at } })
      await bump(bakeryId)
    },
    pulse: (bakeryId: string) => pulses.findOne({ _id: bakeryId, bakeryId }),
    async knownMessages(bakeryId: string, conversationId: string, ids: string[]) {
      if (!ids.length) return []
      return messages.find({ bakeryId, conversationId, _id: { $in: ids } }).toArray()
    },
    async recentMessages(bakeryId: string, conversationId: string, limit = 50) {
      return (await messages.find({ bakeryId, conversationId }).sort({ at: -1 }).limit(limit).toArray()).reverse()
    },
    claimSend: (bakeryId: string, key: string) => once(sends.insertOne({ _id: `${bakeryId}:${key}`, bakeryId, expiresAt: new Date(Date.now() + 86_400_000) })),
    async releaseSend(bakeryId: string, key: string) {
      await sends.deleteOne({ _id: `${bakeryId}:${key}`, bakeryId })
    },
    async removeConversation(bakeryId: string, conversationId: string) {
      await messages.deleteMany({ bakeryId, conversationId })
      await conversations.deleteOne({ _id: conversationId, bakeryId })
      await bump(bakeryId)
    },
    async clear(bakeryId: string) {
      await Promise.all(SOCIAL_COLLECTIONS.map(name => db.collection(name).deleteMany({ bakeryId })))
    },
    async export(bakeryId: string) {
      const [sent, chats, lines] = await Promise.all([
        posts.find({ bakeryId }).toArray(), conversations.find({ bakeryId }).toArray(), messages.find({ bakeryId }).sort({ at: 1 }).toArray(),
      ])
      return {
        posts: sent.filter(post => post.postId).map(({ postId, message, scheduledFor, createdAt }) => ({ postId, message, scheduledFor, createdAt })),
        conversations: chats.map(chat => ({
          channel: chat.channel, name: chat.name, requestId: chat.requestId, paymentLink: chat.paymentLink,
          messages: lines.filter(line => line.conversationId === chat._id).map(({ from, text, at }) => ({ from, text, at })),
        })),
      }
    },
  }
}
