import { isPaymentService, MAX_LINK_CENTS, paymentLine, paymentServiceName } from '@/lib/payments/handles'
import { dailyCapacityForLocation, reservedQuantity } from '@/lib/workspace/capacity'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { locationLabel } from '@/lib/workspace/locations'
import { calendarDateInTimeZone } from '@/lib/workspace/service'
import type { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { channelName, INBOX_PAGE, paymentLinkOf, REPLY_WINDOW, replyProblem, type ConversationView, type InboxChannel, type MessageView } from '@/lib/social/rules'

// Sample Messenger and Instagram conversations for the public demo. They stay in the
// visitor's tab. Nothing is sent to Facebook, Instagram or a customer.

type Line = MessageView
type Chat = ConversationView & { customerAt: string; messages: Line[] }

export type DemoInbox = { chats: Chat[]; sent: Set<string> }

const HOUR = 60 * 60 * 1000

function view(chat: Chat): ConversationView {
  const { customerAt: _customerAt, messages: _messages, ...conversation } = chat
  return conversation
}

function sample(now: Date, id: string, channel: InboxChannel, name: string, hoursAgo: number, lines: [Line['from'], string][], unread: boolean): Chat {
  const customerAt = new Date(now.getTime() - hoursAgo * HOUR)
  const messages = lines.map(([from, text], index) => ({
    id: `${id}-${index + 1}`, from, text, at: new Date(customerAt.getTime() - (lines.length - 1 - index) * 8 * 60_000).toISOString(),
  }))
  const last = messages[messages.length - 1]
  return {
    id, channel, name, lastText: last.text, lastAt: last.at, customerAt: customerAt.toISOString(),
    replyUntil: new Date(customerAt.getTime() + REPLY_WINDOW).toISOString(),
    unread, manual: false, requestId: '', paymentLink: '', messages,
  }
}

export function createDemoInbox(now = new Date()): DemoInbox {
  return {
    sent: new Set(),
    chats: [
      sample(now, 'demo-messenger-maya', 'messenger', 'Maya Sample', 2, [
        ['customer', 'Hi! Can I pick up a dozen croissants on Saturday morning?'],
      ], true),
      sample(now, 'demo-instagram-noah', 'instagram', 'Noah Sample', 5, [
        ['customer', 'Do you make a cake for 12 people?'],
        ['bakery', 'Yes. Celebration cakes are made to order and need two days.'],
        ['customer', 'Great. Can you write Happy birthday Sam on it?'],
      ], true),
      sample(now, 'demo-messenger-lena', 'messenger', 'Lena Sample', 30, [
        ['customer', 'Are you open this Sunday?'],
      ], false),
    ],
  }
}

export function listDemoInbox(inbox: DemoInbox): ConversationView[] {
  return [...inbox.chats].sort((left, right) => right.lastAt.localeCompare(left.lastAt)).map(view)
}

function chatOf(inbox: DemoInbox, id: unknown): Chat {
  const chat = typeof id === 'string' ? inbox.chats.find(entry => entry.id === id) : undefined
  if (!chat) throw new WorkspaceNotFoundError('That conversation isn’t in DoughForge anymore.')
  return chat
}

function opened(chat: Chat) {
  return { conversation: view(chat), messages: chat.messages.map(line => ({ ...line })), older: false, newer: false }
}

function demoPage(value: unknown): number {
  const page = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0
  return Number.isInteger(page) && page >= 0 ? page : 0
}

function demoList(inbox: DemoInbox, page = 0) {
  const conversations = listDemoInbox(inbox)
  return { conversations: conversations.slice(page * INBOX_PAGE, page * INBOX_PAGE + INBOX_PAGE), more: (page + 1) * INBOX_PAGE < conversations.length, page }
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function draftsFor(chat: Chat): string[] {
  switch (chat.id) {
    case 'demo-messenger-maya':
      return [
        'Yes. A dozen butter croissants is $51. Pickup is Saturday morning. What time works for you?',
        'A dozen croissants is $51. Saturday morning pickup is open. What time should we have them ready?',
        'Yes, we can do a dozen. Tell me the Saturday pickup time that works for you.',
      ]
    case 'demo-instagram-noah':
      return [
        'Yes. We can write Happy birthday Sam on a celebration cake. I’ll hold Saturday if that works.',
        'We can add Happy birthday Sam. Celebration cakes need two days. Does Saturday work?',
        'Yes. I can hold a celebration cake for Saturday with Happy birthday Sam on it.',
      ]
    case 'demo-messenger-lena':
      return [
        'Thanks for asking. I’ll check Sunday hours and write back.',
        'I’ll confirm Sunday hours and reply here.',
      ]
    default:
      return [`Thanks for writing, ${chat.name}. I’ll check that and reply here.`]
  }
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)
}

async function createDemoOrder(store: MemoryWorkspaceStore, bakeryId: string, chat: Chat, input: Record<string, unknown>) {
  if (chat.requestId) throw new WorkspaceError(409, 'order_exists', 'This conversation already has an order.')
  const [bakery, catalog, locations, existing] = await Promise.all([
    store.getBakery(bakeryId), store.listCatalog(bakeryId), store.listLocations(bakeryId), store.listRequests(bakeryId),
  ])
  if (!bakery) throw new WorkspaceNotFoundError('Bakery not found.')
  const issues: string[] = []
  const customerName = textOf(input.customerName).trim()
  if (!customerName || customerName.length > 120) issues.push('Enter the customer’s name.')
  const email = textOf(input.email).trim().toLowerCase()
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) issues.push('Check the email address or leave it empty.')
  const phone = textOf(input.phone).trim().slice(0, 40)
  const fulfillment = input.fulfillment === 'local_delivery' ? 'local_delivery' : 'pickup'
  const preferredDate = textOf(input.preferredDate)
  if (!isDate(preferredDate)) issues.push('Choose a date for the order.')
  else if (preferredDate < calendarDateInTimeZone(new Date(), bakery.timezone)) issues.push('Choose a date that isn’t in the past.')
  const locationId = textOf(input.locationId)
  const location = locationId ? locations.find(entry => entry.id === locationId) : locations.length === 1 ? locations[0] : undefined
  if (!location) issues.push('Choose a location for the order.')

  const wanted = Array.isArray(input.items) ? input.items.slice(0, 30) : []
  const quantities = new Map<string, number>()
  for (const entry of wanted) {
    const row = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const id = textOf(row.catalogItemId)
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
    if (location) {
      const capacity = dailyCapacityForLocation(item, location.id)
      if (capacity > 0 && reservedQuantity(existing, item.id, preferredDate, location.id) + quantity > capacity) waitlisted = true
    }
    if (quantity > 100) issues.push('Use a quantity from 1 to 100.')
    return [{ catalogItemId: item.id, name: item.name, quantity, unitPriceCents: item.priceCents }]
  })
  if (issues.length || !location) throw new WorkspaceValidationError([...new Set(issues)])

  const subtotal = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0)
  const fee = fulfillment === 'local_delivery' && subtotal < bakery.storefront.freeDeliveryOverCents ? bakery.storefront.deliveryFeeCents : 0
  const notes = [`From ${channelName(chat.channel)}.`, textOf(input.notes).trim().slice(0, 1_000)].filter(Boolean).join(' ')
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  chat.requestId = id
  try {
    await store.createRequest({
      id, bakeryId, customerName, email, phone, fulfillment, preferredDate, locationId: location.id, locationName: locationLabel(location),
      notes, items, estimatedSubtotalCents: subtotal, estimatedDeliveryFeeCents: fee, status: waitlisted ? 'waitlisted' : 'requested', createdAt: now, updatedAt: now,
    })
  } catch (error) {
    chat.requestId = ''
    throw error
  }
}

export async function answerDemoInbox(store: MemoryWorkspaceStore, bakeryId: string, inbox: DemoInbox, input: Record<string, unknown>): Promise<unknown> {
  const action = textOf(input.action)
  switch (action) {
    case 'list':
      return demoList(inbox, demoPage(input.page))
    case 'live': {
      const listed = demoList(inbox, 0)
      const id = textOf(input.id)
      if (!id) return listed
      const chat = inbox.chats.find(entry => entry.id === id)
      if (!chat) return { ...listed, gone: true }
      chat.unread = false
      const known = Array.isArray(input.known) ? input.known.filter((entry): entry is string => typeof entry === 'string') : []
      const have = new Set(chat.messages.map(line => line.id))
      return {
        ...listed,
        conversations: listed.conversations.map(entry => entry.id === chat.id ? view(chat) : entry),
        conversation: view(chat),
        messages: chat.messages.filter(line => !known.includes(line.id)).map(line => ({ ...line })),
        removed: known.filter(entry => !have.has(entry)),
      }
    }
    case 'open': {
      const chat = chatOf(inbox, input.id)
      chat.unread = false
      return opened(chat)
    }
    case 'draft': {
      const chat = chatOf(inbox, input.id)
      if (chat.manual) throw new WorkspaceValidationError(['Suggested replies are off for this conversation.'])
      const drafts = draftsFor(chat)
      return { draft: drafts[0], drafts }
    }
    case 'send': {
      if (input.approved !== true) throw new WorkspaceValidationError(['Press Send to send this reply.'])
      const key = textOf(input.key)
      if (!key) throw new WorkspaceValidationError(['Press Send to send this reply.'])
      if (inbox.sent.has(key)) throw new WorkspaceError(409, 'reply_sent', 'This reply was already sent.')
      const chat = chatOf(inbox, input.id)
      const text = textOf(input.text)
      const problem = replyProblem(chat.channel, text)
      if (problem) throw new WorkspaceValidationError([problem])
      if (Date.now() - Date.parse(chat.customerAt) >= REPLY_WINDOW) {
        throw new WorkspaceError(409, 'reply_window_closed', 'More than 24 hours have passed since this customer last wrote. You can reply here after they write again.')
      }
      const paymentLink = paymentLinkOf(textOf(input.paymentLink))
      if (paymentLink === null) throw new WorkspaceValidationError(['Use a payment link that starts with https://.'])
      if (paymentLink && !text.includes(paymentLink)) throw new WorkspaceValidationError(['Add the payment link to the reply text before sending.'])
      inbox.sent.add(key)
      const at = new Date().toISOString()
      chat.messages.push({ id: crypto.randomUUID(), from: 'bakery', text, at })
      chat.lastText = text
      chat.lastAt = at
      if (paymentLink) chat.paymentLink = paymentLink
      return { ...opened(chat), ...demoList(inbox, demoPage(input.page)) }
    }
    case 'payment': {
      chatOf(inbox, input.id)
      const { service, amountCents } = input
      if (!isPaymentService(service)) throw new WorkspaceValidationError(['Choose Venmo or Cash App.'])
      const amount = amountCents ?? null
      if (amount !== null && (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > MAX_LINK_CENTS)) {
        throw new WorkspaceValidationError(['Enter an amount from $0.01 to $10,000, or leave it empty.'])
      }
      // A reserved example address, so a sample link never pays a real person.
      const url = `https://example.com/${service === 'venmo' ? 'venmo' : 'cash-app'}/sample-bakery${amount ? `/${(amount / 100).toFixed(2)}` : ''}`
      return { line: paymentLine({ service, name: paymentServiceName(service), handle: '', url }, amount), url }
    }
    case 'manual': {
      const chat = chatOf(inbox, input.id)
      chat.manual = input.manual === true
      return { ...opened(chat), ...demoList(inbox, demoPage(input.page)) }
    }
    case 'order': {
      const chat = chatOf(inbox, input.id)
      await createDemoOrder(store, bakeryId, chat, input)
      return { ...opened(chat), ...demoList(inbox, demoPage(input.page)) }
    }
    case 'delete': {
      if (input.approved !== true) throw new WorkspaceValidationError(['Confirm that you want to delete this conversation.'])
      chatOf(inbox, input.id)
      inbox.chats = inbox.chats.filter(chat => chat.id !== input.id)
      return demoList(inbox, demoPage(input.page))
    }
    default:
      throw new WorkspaceValidationError(['Choose what to do with this conversation.'])
  }
}
