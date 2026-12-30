import { assertMembershipAction, type WorkspaceAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { resolveMembership } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, BakeryPaymentHandles, WorkspaceActor } from '@/lib/workspace/types'
import {
  isPaymentService, MAX_LINK_CENTS, orderPayment, parsePaymentHandles, paymentLine, paymentLinks, paymentServiceName, savedPaymentHandles,
} from './handles'

async function memberBakery(store: WorkspaceStore, actor: WorkspaceActor | null, action: WorkspaceAction, bakeryId?: string): Promise<Bakery> {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const membership = await resolveMembership(store, actor.userId, bakeryId)
  if (!membership || membership.userId !== actor.userId) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, action)
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  return bakery
}

export async function getPaymentHandles(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId?: string): Promise<BakeryPaymentHandles> {
  return savedPaymentHandles((await memberBakery(store, actor, 'read-invoices', bakeryId)).payments)
}

// The same people who set the deposit percent choose where customers pay.
export async function savePaymentHandles(store: WorkspaceStore, actor: WorkspaceActor | null, input: unknown, bakeryId?: string): Promise<BakeryPaymentHandles> {
  const bakery = await memberBakery(store, actor, 'update-storefront', bakeryId)
  const handles = parsePaymentHandles(input)
  await store.setBakeryPayments(bakery.id, handles, new Date().toISOString())
  return handles
}

// A line for an inbox reply. The link always comes from the saved handle. Without an
// amount, a confirmed order from this conversation supplies one.
export async function replyPaymentLine(
  store: WorkspaceStore, bakeryId: string, orderId: string, input: { service?: unknown; amountCents?: unknown }
): Promise<{ line: string; url: string }> {
  const { service, amountCents } = input
  if (!isPaymentService(service)) throw new WorkspaceValidationError(['Choose Venmo or Cash App.'])
  const typed = amountCents === undefined || amountCents === null || amountCents === '' ? null : amountCents
  if (typed !== null && (typeof typed !== 'number' || !Number.isInteger(typed) || typed < 1 || typed > MAX_LINK_CENTS)) {
    throw new WorkspaceValidationError(['Enter an amount from $0.01 to $10,000, or leave it empty.'])
  }
  const bakery = await store.getBakery(bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  const found = orderId ? await store.getRequest(orderId) : null
  const order = found?.bakeryId === bakery.id ? found : null
  const amount = typed ?? (order ? orderPayment(bakery, order, await store.getInvoiceByRequest(order.id))?.amountCents ?? null : null)
  const link = paymentLinks(bakery.payments, amount, order?.id).find(entry => entry.service === service)
  if (!link) throw new WorkspaceValidationError([`Add your ${paymentServiceName(service)} in Shop settings first.`])
  return { line: paymentLine(link, amount), url: link.url }
}
