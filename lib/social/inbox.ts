import { randomUUID } from 'node:crypto'
import { ProviderError } from '@/lib/connections/types'
import { replyPaymentLine } from '@/lib/payments/service'
import { dailyCapacityForLocation, reservedQuantity } from '@/lib/workspace/capacity'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { locationLabel } from '@/lib/workspace/locations'
import { calendarDateInTimeZone } from '@/lib/workspace/service'
import type { ShopRequest } from '@/lib/workspace/types'
import { importNextConversations, importOlderMessages, inboxHasMore } from './history'
import { approvalKey, field, onPage, requireApproval, type Social } from './posts'
import { channelName, INBOX_PAGE, paymentLinkOf, REPLY_WINDOW, replyProblem, type ConversationView, type MessageView } from './rules'
import type { Conversation } from './store'

export function conversationView(chat: Conversation): ConversationView {
  return {
    id: chat._id, channel: chat.channel, name: chat.name || `${channelName(chat.channel)} customer`, lastText: chat.lastText,
    lastAt: chat.lastAt.toISOString(), replyUntil: new Date(chat.customerAt.getTime() + REPLY_WINDOW).toISOString(),
    unread: chat.unread, manual: chat.manual, requestId: chat.requestId, paymentLink: chat.paymentLink,
  }
}

export async function ownConversation(social: Social, id: unknown): Promise<Conversation> {
  const chat = typeof id === 'string' ? await social.store.conversation(social.bakeryId, id) : null
  if (!chat) throw new WorkspaceNotFoundError('That conversation isn’t in DoughForge anymore.')
  return chat
}

export function inboxPage(value: unknown): number {
  const page = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0
  return Number.isInteger(page) && page >= 0 && page <= 10_000 ? page : 0
}

export async function listConversations(social: Social): Promise<ConversationView[]> {
  return (await listInbox(social, 0)).conversations
}

export async function listInbox(social: Social, page = 0): Promise<{ conversations: ConversationView[]; more: boolean; page: number }> {
  const skip = page * INBOX_PAGE
  let stored = await social.store.conversationCount(social.bakeryId)
  const live = await social.connections.store.get(social.bakeryId, 'facebook', 'live')
  if (skip >= stored && live?.page && inboxHasMore(stored, Math.max(page - 1, 0), live.page)) {
    await importNextConversations(social.connections, social.bakeryId, social.actor.userId)
    stored = await social.store.conversationCount(social.bakeryId)
  }
  const current = await social.connections.store.get(social.bakeryId, 'facebook', 'live')
  const conversations = (await social.store.conversations(social.bakeryId, skip, INBOX_PAGE)).map(conversationView)
  return { conversations, more: inboxHasMore(stored, page, current?.page), page }
}

export async function openConversation(social: Social, id: unknown, page = 0): Promise<{ conversation: ConversationView; messages: MessageView[]; older: boolean; newer: boolean }> {
  let chat = await ownConversation(social, id)
  if (chat.unread) {
    await social.store.updateConversation(social.bakeryId, chat._id, { unread: false })
    chat = { ...chat, unread: false }
  }
  if (!chat.name) {
    const { channel, customerId } = chat
    const name = await onPage(social, ({ facebook, token }) => facebook.customerName(customerId, token, channel).catch(() => ''), chat.pageId).catch(() => '')
    if (name) {
      await social.store.updateConversation(social.bakeryId, chat._id, { name })
      chat = { ...chat, name }
    }
  }
  const skip = page * INBOX_PAGE
  let stored = await social.store.threadCount(social.bakeryId, chat._id)
  if (skip >= stored && chat.messagesAfter) {
    await importOlderMessages(social.connections, social.bakeryId, social.actor.userId, chat)
    chat = await ownConversation(social, chat._id)
    stored = await social.store.threadCount(social.bakeryId, chat._id)
  }
  const lines = await social.store.thread(social.bakeryId, chat._id, INBOX_PAGE, skip)
  return {
    conversation: conversationView(chat),
    messages: lines.map(line => ({ id: line._id, from: line.from, text: line.text, at: line.at.toISOString() })),
    older: skip + lines.length < stored || (skip + lines.length >= stored && !!chat.messagesAfter),
    newer: page > 0,
  }
}

export function windowOpen(chat: Pick<Conversation, 'customerAt'>, now = Date.now()): boolean {
  return now - chat.customerAt.getTime() < REPLY_WINDOW
}

export async function sendReply(social: Social, input: Record<string, unknown>): Promise<void> {
  requireApproval(input)
  const key = approvalKey(input.key)
  const chat = await ownConversation(social, input.id)
  const text = field(input, 'text')
  const problem = replyProblem(chat.channel, text)
  if (problem) throw new WorkspaceValidationError([problem])
  if (!windowOpen(chat)) throw new WorkspaceError(409, 'reply_window_closed', 'More than 24 hours have passed since this customer last wrote. You can reply here after they write again.')
  const paymentLink = paymentLinkOf(field(input, 'paymentLink'))
  if (paymentLink === null) throw new WorkspaceValidationError(['Use a payment link that starts with https://.'])
  if (paymentLink && !text.includes(paymentLink)) throw new WorkspaceValidationError(['Add the payment link to the reply text before sending.'])

  await onPage(social, async ({ facebook, page, token }) => {
    if (!page.messaging) throw new WorkspaceError(409, 'messaging_off', 'Reconnect Facebook and allow messages to reply from DoughForge.')
    if (chat.channel === 'instagram' && !page.instagramId) throw new WorkspaceError(409, 'messaging_off', 'Reconnect Facebook and allow Instagram messages to reply.')
    if (!await social.store.claimSend(social.bakeryId, key)) throw new WorkspaceError(409, 'reply_sent', 'This reply was already sent.')
    let mid: string
    try {
      mid = await facebook.sendMessage(page.id, token, chat.customerId, text)
    } catch (error) {
      if (!(error instanceof ProviderError && error.kind === 'unavailable')) await social.store.releaseSend(social.bakeryId, key)
      throw error
    }
    await social.store.receive({
      bakeryId: social.bakeryId, pageId: page.id, channel: chat.channel, customerId: chat.customerId, mid, from: 'bakery', text, at: new Date(), sentBy: social.actor.userId,
    })
    if (paymentLink) await social.store.updateConversation(social.bakeryId, chat._id, { paymentLink })
  }, chat.pageId)
}

// Builds a Venmo or Cash App line for the reply. Nothing is sent.
export async function inboxPaymentLine(social: Social, input: Record<string, unknown>) {
  const chat = await ownConversation(social, input.id)
  return replyPaymentLine(social.workspace, social.bakeryId, chat.requestId, { service: input.service, amountCents: input.amountCents })
}

export async function setManual(social: Social, input: Record<string, unknown>): Promise<void> {
  const chat = await ownConversation(social, input.id)
  await social.store.updateConversation(social.bakeryId, chat._id, { manual: input.manual === true })
}

export async function deleteConversation(social: Social, input: Record<string, unknown>): Promise<void> {
  requireApproval(input)
  const chat = await ownConversation(social, input.id)
  await social.store.removeConversation(social.bakeryId, chat._id)
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)
}

export async function createOrder(social: Social, input: Record<string, unknown>): Promise<ShopRequest> {
  const { bakeryId, workspace, store } = social
  const chat = await ownConversation(social, input.id)
  if (chat.requestId) throw new WorkspaceError(409, 'order_exists', 'This conversation already has an order.')
  const [bakery, catalog, locations, existing] = await Promise.all([
    workspace.getBakery(bakeryId), workspace.listCatalog(bakeryId), workspace.listLocations(bakeryId), workspace.listRequests(bakeryId),
  ])
  if (!bakery) throw new WorkspaceNotFoundError('Bakery not found.')
  const issues: string[] = []
  const customerName = field(input, 'customerName').trim()
  if (!customerName || customerName.length > 120) issues.push('Enter the customer’s name.')
  const email = field(input, 'email').trim().toLowerCase()
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) issues.push('Check the email address or leave it empty.')
  const phone = field(input, 'phone').trim().slice(0, 40)
  const fulfillment = input.fulfillment === 'local_delivery' ? 'local_delivery' : 'pickup'
  const preferredDate = field(input, 'preferredDate')
  if (!isDate(preferredDate)) issues.push('Choose a date for the order.')
  else if (preferredDate < calendarDateInTimeZone(new Date(), bakery.timezone)) issues.push('Choose a date that isn’t in the past.')
  const locationId = field(input, 'locationId')
  const location = locationId ? locations.find(entry => entry.id === locationId) : locations.length === 1 ? locations[0] : undefined
  if (!location) issues.push('Choose a location for the order.')

  const wanted = Array.isArray(input.items) ? input.items.slice(0, 30) : []
  const quantities = new Map<string, number>()
  for (const entry of wanted) {
    const row = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const id = field(row, 'catalogItemId')
    const quantity = row.quantity
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      issues.push('Use a quantity from 1 to 100.')
      continue
    }
    quantities.set(id, (quantities.get(id) ?? 0) + quantity)
  }
  if (!quantities.size && !issues.length) issues.push('Add at least one product.')
  let waitlisted = false
  const items = [...quantities].flatMap(([id, quantity]) => {
    const item = catalog.find(entry => entry.id === id)
    if (!item) {
      issues.push('One of the products is no longer in your catalog.')
      return []
    }
    if (quantity > 100) issues.push('Use a quantity from 1 to 100.')
    if (location) {
      const capacity = dailyCapacityForLocation(item, location.id)
      if (capacity > 0 && reservedQuantity(existing, item.id, preferredDate, location.id) + quantity > capacity) waitlisted = true
    }
    return [{ catalogItemId: item.id, name: item.name, quantity, unitPriceCents: item.priceCents }]
  })
  if (issues.length || !location) throw new WorkspaceValidationError([...new Set(issues)])

  const subtotal = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0)
  const fee = fulfillment === 'local_delivery' && subtotal < bakery.storefront.freeDeliveryOverCents ? bakery.storefront.deliveryFeeCents : 0
  const notes = [`From ${channelName(chat.channel)}.`, field(input, 'notes').trim().slice(0, 1_000)].filter(Boolean).join(' ')
  const now = new Date().toISOString()
  const id = randomUUID()
  if (!await store.claimOrder(bakeryId, chat._id, id)) throw new WorkspaceError(409, 'order_exists', 'This conversation already has an order.')
  try {
    return await workspace.createRequest({
      id, bakeryId, customerName, email, phone, fulfillment, preferredDate, locationId: location.id, locationName: locationLabel(location),
      notes, items, estimatedSubtotalCents: subtotal, estimatedDeliveryFeeCents: fee, status: waitlisted ? 'waitlisted' : 'requested', createdAt: now, updatedAt: now,
    })
  } catch (error) {
    await store.updateConversation(bakeryId, chat._id, { requestId: '' })
    throw error
  }
}
