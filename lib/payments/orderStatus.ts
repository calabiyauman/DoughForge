import { readToken, signToken } from '@/lib/signedToken'
import { getWorkspaceConfig } from '@/lib/workspace/config'
import { WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { assertKillSwitchOpen, isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { orderReference } from '@/lib/workspace/orderReference'
import { shopLinkState } from '@/lib/workspace/publicAvailability'
import { calendarDateInTimeZone } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, FulfillmentType, Invoice, RequestStatus, ShopRequest } from '@/lib/workspace/types'
import { hasPaymentHandles, orderPayment, paymentDue, paymentLinks, takesPayment, type OrderPayment, type StaffPayment } from './handles'

// Server only: the signing secret stays here.

type Env = Record<string, string | undefined>
export type OrderLinkKeys = { secret: string; origin: string }

export function orderLinkKeys(env: Env = process.env): OrderLinkKeys {
  const { authSecret, authUrl } = getWorkspaceConfig(env)
  let origin = ''
  try {
    if (authUrl) origin = new URL(authUrl).origin
  } catch { /* Links stay relative. */ }
  return { secret: authSecret, origin }
}

// What anyone holding the link sees. No name, contact details or notes.
export type PublicOrderStatus = {
  bakeryName: string
  reference: string
  status: RequestStatus
  fulfillment: FulfillmentType
  date: string
  pickupWindow?: string
  pickupWindowOptions?: string[]
  locationName: string
  items: { name: string; quantity: number }[]
  payment: OrderPayment | null
  // Staff recorded the full amount.
  paid: boolean
  shopHref: string | null
}

// The same order always gets the same link, so a reviewed email keeps its fingerprint.
export function orderStatusPath(secret: string, slug: string, order: Pick<ShopRequest, 'id' | 'bakeryId'>): string {
  return `/shop/${slug}/order/${signToken(secret, 'order-status', JSON.stringify([order.bakeryId, order.id]))}`
}

function readOrderLink(secret: string, token: unknown): { bakeryId: string; orderId: string } | null {
  const value = readToken(secret, 'order-status', token)
  if (!value) return null
  try {
    const [bakeryId, orderId] = JSON.parse(value) as unknown[]
    return typeof bakeryId === 'string' && typeof orderId === 'string' ? { bakeryId, orderId } : null
  } catch {
    return null
  }
}

// Existing orders remain accessible if the owner closes new ordering. Public lookup
// separately rejects suspended bakeries.
const linksOpen = (bakery: Bakery) => bakery.onboardingComplete

export async function receiptStatusPath(store: WorkspaceStore, slug: string, order: ShopRequest, keys: OrderLinkKeys): Promise<string | null> {
  const bakery = await store.getBakery(order.bakeryId)
  return bakery && keys.secret && linksOpen(bakery) ? orderStatusPath(keys.secret, slug, order) : null
}

export function emailOrderLink(keys: OrderLinkKeys, env: Env = process.env) {
  return (bakery: Bakery, order: ShopRequest): string | null =>
    keys.origin && linksOpen(bakery) && !isKillSwitchSurfaceDisabled('public-shop', env)
      ? `${keys.origin}${orderStatusPath(keys.secret, bakery.storefront.slug, order)}` : null
}

export async function getPublicOrderStatus(store: WorkspaceStore, slug: string, token: unknown, secret: string, env: Env = process.env): Promise<PublicOrderStatus> {
  assertKillSwitchOpen('public-shop', env)
  const missing = new WorkspaceNotFoundError('This order link isn’t available.')
  const link = readOrderLink(secret, token)
  if (!link) throw missing
  const bakery = await store.findBakeryForExistingOrder(slug)
  if (!bakery || bakery.id !== link.bakeryId || !linksOpen(bakery)) throw missing
  const order = await store.getRequest(link.orderId)
  if (!order || order.bakeryId !== bakery.id) throw missing
  const found = await store.getInvoiceByRequest(order.id)
  const invoice = found?.bakeryId === bakery.id ? found : null
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  return {
    bakeryName: bakery.name,
    reference: orderReference(order.id),
    status: order.status,
    fulfillment: order.fulfillment,
    date: order.preferredDate,
    pickupWindow: order.pickupWindow || '',
    pickupWindowOptions: order.fulfillment === 'pickup' && ['requested', 'confirmed', 'waitlisted'].includes(order.status) && order.preferredDate > today
      ? bakery.storefront.pickupWindows?.[order.locationId] ?? [] : [],
    locationName: order.locationName,
    items: order.items.map(({ name, quantity }) => ({ name, quantity })),
    payment: orderPayment(bakery, order, invoice),
    paid: invoice?.status === 'recorded_paid',
    shopHref: bakery.storefront.enabled && shopLinkState(bakery.storefront, today) === 'open' ? `/shop/${slug}` : null,
  }
}

export async function changePublicPickupWindow(store: WorkspaceStore, slug: string, token: unknown, secret: string, value: unknown, env: Env = process.env): Promise<PublicOrderStatus> {
  assertKillSwitchOpen('public-shop', env)
  const missing = new WorkspaceNotFoundError('This order link isn’t available.')
  const link = readOrderLink(secret, token)
  if (!link) throw missing
  const bakery = await store.findBakeryForExistingOrder(slug)
  if (!bakery || bakery.id !== link.bakeryId || !linksOpen(bakery)) throw missing
  const order = await store.getRequest(link.orderId)
  if (!order || order.bakeryId !== bakery.id) throw missing
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  if (order.fulfillment !== 'pickup' || !['requested', 'confirmed', 'waitlisted'].includes(order.status) || order.preferredDate <= today) {
    throw new WorkspaceValidationError(['This pickup window can no longer be changed online. Contact the bakery.'])
  }
  const windows = bakery.storefront.pickupWindows?.[order.locationId] ?? []
  if (typeof value !== 'string' || !windows.includes(value)) throw new WorkspaceValidationError(['Choose a pickup window offered by this bakery.'])
  await store.updateRequestPickupWindow(order, value, new Date().toISOString())
  return getPublicOrderStatus(store, slug, token, secret, env)
}

// For staff to copy. Empty when the bakery saved no handles.
export function staffPayments(
  bakery: Bakery, orders: ShopRequest[], invoices: Invoice[], keys: OrderLinkKeys, env: Env = process.env
): Record<string, StaffPayment> {
  if (!hasPaymentHandles(bakery.payments)) return {}
  const link = emailOrderLink(keys, env)
  const byOrder = new Map(invoices.map(invoice => [invoice.requestId, invoice]))
  return Object.fromEntries(orders.flatMap(order => {
    const invoice = byOrder.get(order.id)
    let payment = orderPayment(bakery, order, invoice)
    // Staff may still chase what's owed on a finished order.
    if (!payment && order.status === 'completed' && invoice?.bakeryId === bakery.id) {
      const due = paymentDue(invoice, order.status)
      if (due) payment = { ...due, links: paymentLinks(bakery.payments, due.amountCents, order.id) }
    }
    const statusUrl = takesPayment(order.status) ? link(bakery, order) : null
    return payment || statusUrl ? [[order.id, { payment, statusUrl }]] : []
  }))
}

// Fresh links after staff record money. Undefined when the bakery saved no handles.
export async function staffPaymentFor(store: WorkspaceStore, invoice: Invoice, keys: OrderLinkKeys): Promise<StaffPayment | null | undefined> {
  const bakery = await store.getBakery(invoice.bakeryId)
  if (!bakery || !hasPaymentHandles(bakery.payments)) return undefined
  const order = await store.getRequest(invoice.requestId)
  if (!order || order.bakeryId !== bakery.id) return null
  return staffPayments(bakery, [order], [invoice], keys)[order.id] ?? null
}
