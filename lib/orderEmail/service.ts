import { confirmationPayment, hasPaymentHandles } from '@/lib/payments/handles'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { resolveMembership, updateShopRequestStatus } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, RequestStatus, ShopRequest, WorkspaceActor } from '@/lib/workspace/types'
import { isEmailAddress } from './config'
import type { OrderEmailLog } from './log'
import type { EmailProvider } from './resend'
import { composeOrderEmail, type ComposedEmail } from './template'
import {
  emailKind, emailStatus, settled, type EmailKind, type EmailPreview, type EmailStatus, type OrderEmailRecord, type PickupReminderKind, type StoredEmailKind,
} from './types'

export type OrderEmails = {
  // Null when email is not set up or is switched off.
  channel: { from: string; dailyLimit: number; provider: EmailProvider } | null
  log: OrderEmailLog
  contactEmail: (bakeryId: string) => Promise<string | null>
  // The customer's order status page, added beside payment links.
  orderLink?: (bakery: Bakery, order: ShopRequest) => string | null
}
export type OrderEmailTarget = { orderId: string; kind: EmailKind; bakeryId?: string }
export type PreparedEmail = { order: ShopRequest; kind: StoredEmailKind; userId: string; message: ComposedEmail }

const PREVIEWED_FROM: Record<EmailKind, readonly RequestStatus[]> = {
  confirmed: ['requested', 'confirmed'],
  ready: ['confirmed', 'ready'],
}

// The recipient and every word come from the saved order and bakery. Callers
// supply only which order and which of the two emails.
async function compose(
  store: WorkspaceStore, actor: WorkspaceActor | null, emails: OrderEmails, { orderId, kind, bakeryId }: OrderEmailTarget
): Promise<PreparedEmail | { unavailable: string }> {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const membership = await resolveMembership(store, actor.userId, bakeryId)
  if (!membership || membership.userId !== actor.userId) throw new WorkspaceForbiddenError()
  // Whoever may make the status change may send its email.
  assertMembershipAction(membership, membership.bakeryId, kind === 'ready' ? 'mark-orders-ready' : 'write-requests')
  const order = await store.getRequest(orderId)
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery || !order || order.bakeryId !== bakery.id) throw new WorkspaceNotFoundError('Shop request was not found.')
  if (!PREVIEWED_FROM[kind].includes(order.status)) throw new WorkspaceValidationError([`This order is ${order.status}, so this email doesn’t apply.`])
  if (!emails.channel) return { unavailable: 'No email will be sent. Order emails are turned off.' }
  if (!isEmailAddress(order.email)) return { unavailable: 'No email will be sent. This order has no valid email address.' }
  const contact = await emails.contactEmail(bakery.id)
  const locations = await store.listLocations(bakery.id)
  const due = kind === 'confirmed' && hasPaymentHandles(bakery.payments)
    ? confirmationPayment(bakery, order, await store.getInvoiceByRequest(order.id)) : null
  const message = composeOrderEmail(kind, {
    payment: due && { ...due, statusUrl: emails.orderLink?.(bakery, order) ?? null },
    statusUrl: kind === 'confirmed' ? emails.orderLink?.(bakery, order) ?? null : null,
    order, bakeryName: bakery.name, from: emails.channel.from,
    location: locations.find(row => row.id === order.locationId && row.bakeryId === bakery.id) ?? null,
    replyTo: contact && isEmailAddress(contact) ? contact : null,
  })
  return { order, kind, userId: actor.userId, message }
}

// The owner enabled automatic fixed-price orders, and this customer just placed one.
// No public input can choose the recipient or message other than the saved order.
export async function sendAutomaticOrderConfirmation(store: WorkspaceStore, emails: OrderEmails, order: ShopRequest, takeRecipient: () => Promise<boolean>): Promise<EmailStatus | null> {
  if (order.status !== 'confirmed' || !emails.channel || !isEmailAddress(order.email)) return null
  const bakery = await store.getBakery(order.bakeryId)
  if (!bakery) return null
  const previous = await emails.log.find(bakery.id, recordId(order, 'confirmed'))
  if (previous) return emailStatus(settled(previous).state, settled(previous).failure)
  if (!await takeRecipient()) return null
  const locations = await store.listLocations(bakery.id)
  const contact = await emails.contactEmail(bakery.id)
  const due = hasPaymentHandles(bakery.payments) ? confirmationPayment(bakery, order, await store.getInvoiceByRequest(order.id)) : null
  const statusUrl = emails.orderLink?.(bakery, order) ?? null
  const message = composeOrderEmail('confirmed', {
    order, bakeryName: bakery.name, location: locations.find(row => row.id === order.locationId) ?? null,
    from: emails.channel.from, replyTo: contact && isEmailAddress(contact) ? contact : null,
    payment: due && { ...due, statusUrl }, statusUrl,
  })
  return deliverOrderEmail(emails, { order, kind: 'confirmed', userId: 'automatic-order', message })
}

export async function sendAutomaticPickupReminder(store: WorkspaceStore, emails: OrderEmails, orderId: string, kind: PickupReminderKind, takeRecipient: (order: ShopRequest) => Promise<boolean>): Promise<EmailStatus | null> {
  if (!emails.channel) return null
  const order = await store.getRequest(orderId)
  if (!order || order.fulfillment !== 'pickup' || !['confirmed', 'ready'].includes(order.status) || !isEmailAddress(order.email)) return null
  const bakery = await store.getBakery(order.bakeryId)
  if (!bakery?.storefront.pickupReminders) return null
  const previous = await emails.log.find(bakery.id, recordId(order, kind))
  if (previous) return emailStatus(settled(previous).state, settled(previous).failure)
  if (!await takeRecipient(order)) {
    const now = new Date()
    await emails.log.claim({ _id: recordId(order, kind), bakeryId: bakery.id, orderId: order.id, kind, state: 'failed', failure: 'recipient-limit', attempt: 1, generation: 1, messageId: null, userId: 'automatic-reminder', createdAt: now, updatedAt: now }, null)
    return emailStatus('failed', 'recipient-limit')
  }
  const locations = await store.listLocations(bakery.id)
  const contact = await emails.contactEmail(bakery.id)
  const message = composeOrderEmail(kind, {
    order, bakeryName: bakery.name, location: locations.find(row => row.id === order.locationId) ?? null,
    from: emails.channel.from, replyTo: contact && isEmailAddress(contact) ? contact : null,
    statusUrl: emails.orderLink?.(bakery, order) ?? null,
  })
  return deliverOrderEmail(emails, { order, kind, userId: 'automatic-reminder', message })
}

export async function previewOrderEmail(
  store: WorkspaceStore, actor: WorkspaceActor | null, emails: OrderEmails, target: OrderEmailTarget
): Promise<EmailPreview> {
  const result = await compose(store, actor, emails, target)
  if ('unavailable' in result) return { available: false, message: result.unavailable }
  const { to, replyTo, subject, text, fingerprint } = result.message
  return { available: true, to, replyTo, subject, text, fingerprint }
}

// The exact email this member reviewed, or a refusal. Call before saving anything.
export async function prepareOrderEmail(
  store: WorkspaceStore, actor: WorkspaceActor | null, emails: OrderEmails, target: OrderEmailTarget, fingerprint: unknown
): Promise<PreparedEmail> {
  const result = await compose(store, actor, emails, target)
  if ('unavailable' in result || result.message.fingerprint !== fingerprint) {
    throw new WorkspaceValidationError(['The email changed or can’t be sent any more. Review it again.'])
  }
  return result
}

function recordId({ bakeryId, id }: ShopRequest, kind: StoredEmailKind): string {
  return `${bakeryId}:${id}:${kind}`
}

// Never throws: by now the order is saved, and an email problem must not hide that.
export async function deliverOrderEmail(
  { channel, log }: OrderEmails, { order, kind, userId, message }: PreparedEmail, previous: OrderEmailRecord | null = null
): Promise<EmailStatus> {
  const { fingerprint, ...content } = message
  const now = new Date()
  const record: OrderEmailRecord = {
    _id: recordId(order, kind), bakeryId: order.bakeryId, orderId: order.id, kind, state: 'queued', failure: null,
    attempt: (previous?.attempt ?? 0) + 1,
    generation: previous ? previous.generation + (settled(previous).state === 'failed' ? 1 : 0) : 1,
    messageId: null, userId, createdAt: previous?.createdAt ?? now, updatedAt: now,
  }
  try {
    if (!channel) return emailStatus('failed', 'settings')
    if (!await log.claim(record, previous)) return emailStatus('queued')
    if (!await log.takeSend(order.bakeryId, channel.dailyLimit)) {
      await log.update(record, { state: 'failed', failure: 'daily-limit' })
      return emailStatus('failed', 'daily-limit')
    }
    if (!await log.update(record, { state: 'sending' })) return emailStatus('failed', 'interrupted')
  } catch {
    console.error('An order email was not started.')
    return emailStatus('failed', 'interrupted')
  }
  const result = await channel.provider.send({
    ...content, idempotencyKey: `order-email/${record._id}/${record.generation}/${fingerprint.slice(0, 16)}`,
  }).catch(() => ({ state: 'unknown' as const }))
  const failure = result.state === 'failed' ? result.failure : null
  // Losing this update leaves "sending", which reads as unknown and is never retried by itself.
  await log.update(record, { state: result.state, failure, messageId: result.state === 'sent' ? result.messageId : null })
    .catch(() => console.error('An order email result was not recorded.'))
  return emailStatus(result.state, failure)
}

// The status change is saved first and stays saved whatever happens to the email.
export async function changeOrderStatus(
  store: WorkspaceStore, actor: WorkspaceActor | null, emails: () => Promise<OrderEmails>,
  orderId: string, status: RequestStatus, { bakeryId, fingerprint }: { bakeryId?: string; fingerprint?: unknown } = {}
): Promise<{ request: ShopRequest; email: EmailStatus | null }> {
  if (fingerprint === undefined) {
    return { request: await updateShopRequestStatus(store, actor, orderId, status, bakeryId), email: null }
  }
  const kind = emailKind(status)
  if (!kind) throw new WorkspaceValidationError(['This change has no customer email.'])
  const service = await emails()
  const prepared = await prepareOrderEmail(store, actor, service, { orderId, kind, bakeryId }, fingerprint)
  const request = await updateShopRequestStatus(store, actor, orderId, status, bakeryId, prepared.order)
  return { request, email: await deliverOrderEmail(service, prepared) }
}

// A member's own choice to send later, or again. Nothing calls this automatically.
export async function sendOrderEmail(
  store: WorkspaceStore, actor: WorkspaceActor | null, emails: OrderEmails, target: OrderEmailTarget,
  { fingerprint, acceptDuplicate }: { fingerprint: unknown; acceptDuplicate: unknown }
): Promise<EmailStatus> {
  const prepared = await prepareOrderEmail(store, actor, emails, target, fingerprint)
  if (prepared.order.status !== target.kind) throw new WorkspaceValidationError([`This order is ${prepared.order.status}, so this email doesn’t apply.`])
  const previous = await emails.log.find(prepared.order.bakeryId, recordId(prepared.order, target.kind))
  if (previous) {
    const { state, failure } = settled(previous)
    if (state === 'sent' || state === 'queued' || state === 'sending') throw new WorkspaceValidationError([emailStatus(state, failure).message])
    if (state === 'unknown' && acceptDuplicate !== true) throw new WorkspaceValidationError([emailStatus(state).message])
  }
  return deliverOrderEmail(emails, prepared, previous)
}

// Results for the order screen, by order and kind.
export async function listOrderEmails({ log }: OrderEmails, bakeryId: string): Promise<Record<string, EmailStatus>> {
  return Object.fromEntries((await log.list(bakeryId)).map(record => {
    const { state, failure } = settled(record)
    return [`${record.orderId}:${record.kind}`, emailStatus(state, failure)]
  }))
}
