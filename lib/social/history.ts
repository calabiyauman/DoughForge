import { isFacebook, type PageThread } from '@/lib/connections/meta'
import { withPage, type Connections } from '@/lib/connections/service'
import type { SelectedPage } from '@/lib/connections/types'
import { INBOX_PAGE } from './rules'
import { conversationKey, type Channel, type Conversation, type SocialStore } from './store'
import { messageText } from './webhook'

function historyOf(page: SelectedPage): { messenger: string; instagram: string } {
  return page.history ?? { messenger: '', instagram: '' }
}

function moreHistory(page: SelectedPage): boolean {
  const history = historyOf(page)
  return !!(history.messenger || (page.instagramId && history.instagram))
}

async function saveThreads(
  social: SocialStore, bakeryId: string, page: SelectedPage, channel: Channel, threads: PageThread[],
): Promise<void> {
  const pageIds = [page.id, page.instagramId].filter(Boolean)
  for (const thread of threads) {
    for (const line of thread.messages) {
      const from = pageIds.includes(line.fromId) ? 'bakery' as const : 'customer' as const
      if (from === 'customer' && line.fromId !== thread.customerId) continue
      const body = messageText({
        text: line.text,
        attachments: line.attachments.map(type => ({ type })),
        is_unsupported: line.unsupported,
      }, channel)
      if (!body) continue
      await social.receive({
        bakeryId, pageId: page.id, channel, customerId: thread.customerId, mid: line.id,
        from, text: body, at: line.at, imported: true, name: thread.name,
      })
    }
    if (thread.id) {
      await social.updateConversation(bakeryId, conversationKey(bakeryId, channel, thread.customerId), {
        graphId: thread.id, messagesAfter: thread.messagesAfter,
      })
    }
  }
}

async function saveMessages(
  social: SocialStore, bakeryId: string, page: SelectedPage, chat: Conversation, lines: PageThread['messages'],
): Promise<void> {
  const pageIds = [page.id, page.instagramId].filter(Boolean)
  for (const line of lines) {
    const from = pageIds.includes(line.fromId) ? 'bakery' as const : 'customer' as const
    if (from === 'customer' && line.fromId !== chat.customerId) continue
    const body = messageText({
      text: line.text,
      attachments: line.attachments.map(type => ({ type })),
      is_unsupported: line.unsupported,
    }, chat.channel)
    if (!body) continue
    await social.receive({
      bakeryId, pageId: page.id, channel: chat.channel, customerId: chat.customerId, mid: line.id,
      from, text: body, at: line.at, imported: true, name: chat.name,
    })
  }
}

// Copies the first page of earlier conversations. Later pages wait until the owner asks.
export async function importInboxHistory(connections: Connections, bakeryId: string, userId: string): Promise<void> {
  const social = connections.social
  if (!social || connections.paused || !connections.vault || !isFacebook(connections.providers.facebook)) return
  const live = await connections.store.get(bakeryId, 'facebook', 'live')
  if (!live?.page?.messaging || live.page.historyAt || live.page.history || live.status !== 'active') return
  await withPage(connections, bakeryId, userId, async ({ facebook, page, token, record }) => {
    if (!page.messaging || page.historyAt || page.history) return
    const pageIds = [page.id, page.instagramId].filter(Boolean)
    const messenger = await facebook.pageConversations(page.id, token, 'messenger', pageIds)
    await saveThreads(social, bakeryId, page, 'messenger', messenger.threads)
    const instagram = page.instagramId
      ? await facebook.pageConversations(page.id, token, 'instagram', pageIds)
      : { threads: [], after: '' }
    if (page.instagramId) await saveThreads(social, bakeryId, page, 'instagram', instagram.threads)
    const history = { messenger: messenger.after, instagram: instagram.after }
    await connections.store.update(record, {
      page: { ...page, history, ...(!history.messenger && !history.instagram && { historyAt: new Date() }) },
    })
  })
}

// Fetches one more Graph page of 25 conversations when the stored list cannot fill the requested page.
export async function importNextConversations(connections: Connections, bakeryId: string, userId: string): Promise<void> {
  const social = connections.social
  if (!social || connections.paused || !connections.vault || !isFacebook(connections.providers.facebook)) return
  await withPage(connections, bakeryId, userId, async ({ facebook, page, token, record }) => {
    if (!page.messaging || page.historyAt) return
    const current = await connections.store.get(bakeryId, 'facebook', 'live')
    const latest = current?.page ?? page
    if (!latest.history || latest.historyAt) return
    const channel: Channel | null = latest.history.messenger ? 'messenger' : latest.instagramId && latest.history.instagram ? 'instagram' : null
    if (!channel) {
      await connections.store.update(record, { page: { ...latest, historyAt: new Date() } })
      return
    }
    const after = channel === 'messenger' ? latest.history.messenger : latest.history.instagram
    const pageIds = [latest.id, latest.instagramId].filter(Boolean)
    const next = await facebook.pageConversations(latest.id, token, channel, pageIds, after)
    await saveThreads(social, bakeryId, latest, channel, next.threads)
    const history = { ...latest.history, [channel]: next.after }
    await connections.store.update(record, {
      page: { ...latest, history, ...(!history.messenger && !history.instagram && { historyAt: new Date() }) },
    })
  })
}

export async function importOlderMessages(connections: Connections, bakeryId: string, userId: string, chat: Conversation): Promise<void> {
  const social = connections.social
  if (!social || !chat.graphId || !chat.messagesAfter) return
  await withPage(connections, bakeryId, userId, async ({ facebook, page, token }) => {
    if (!page.messaging || chat.pageId !== page.id) return
    const next = await facebook.pageMessages(chat.graphId ?? '', token, chat.messagesAfter)
    await saveMessages(social, bakeryId, page, chat, next.messages)
    await social.updateConversation(bakeryId, chat._id, { messagesAfter: next.after })
  }, chat.pageId)
}

export function inboxHasMore(stored: number, page: number, pageRecord: SelectedPage | null | undefined): boolean {
  return stored > (page + 1) * INBOX_PAGE || !!(pageRecord && moreHistory(pageRecord) && !pageRecord.historyAt)
}
