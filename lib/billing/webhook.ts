import { CREDIT_PACK_PRICE_CENTS, CREDIT_PACK_SIZE } from '@/lib/billing/sandboxCatalog'
import { grantPurchasedCredits, refreshWalletPeriod, reversePurchasedCredits } from '@/lib/billing/ledger'
import { asSubscriptionStatus, paidPlanActive, planFromPriceId } from '@/lib/billing/plans'
import type { BillingStore } from '@/lib/billing/store'
import type { BillingAccount } from '@/lib/billing/types'
import { randomUUID } from 'node:crypto'

type StripeObject = Record<string, unknown>

function asRecord(value: unknown): StripeObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as StripeObject : {}
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

async function accountFor(store: BillingStore, bakeryId: string, customerId: string, subscriptionId: string) {
  if (bakeryId) {
    const byBakery = await store.getAccount(bakeryId)
    if (byBakery) return byBakery
  }
  if (subscriptionId) {
    const bySubscription = await store.findAccountBySubscription(subscriptionId)
    if (bySubscription) return bySubscription
  }
  if (customerId) return store.findAccountByCustomer(customerId)
  return null
}

async function saveAccount(store: BillingStore, account: BillingAccount) {
  return store.saveAccount({ ...account, updatedAt: new Date().toISOString() })
}

async function fulfillPack(store: BillingStore, session: StripeObject, now: Date) {
  const sessionId = asString(session.id)
  const checkout = await store.findCheckoutByStripeId(sessionId) ?? await store.getCheckout(asString(asRecord(session.metadata).doughforge_checkout))
  if (!checkout) return { bakeryId: '', ignored: true }
  if (asString(session.payment_status) === 'unpaid') return { bakeryId: checkout.bakeryId, ignored: true }
  const metadata = asRecord(session.metadata)
  if (asString(metadata.doughforge_bakery) && asString(metadata.doughforge_bakery) !== checkout.bakeryId) {
    throw new Error('Checkout bakery mismatch')
  }
  if (asNumber(session.amount_subtotal) && asNumber(session.amount_subtotal) !== checkout.chargeCents) {
    throw new Error('Checkout amount mismatch')
  }
  if (asString(session.currency) && asString(session.currency) !== 'usd') throw new Error('Checkout currency mismatch')
  const quantity = checkout.quantity
  if (quantity < 1 || checkout.credits !== quantity * CREDIT_PACK_SIZE || checkout.chargeCents !== quantity * CREDIT_PACK_PRICE_CENTS) {
    throw new Error('Checkout pack mismatch')
  }
  if (checkout.status !== 'paid') {
    await grantPurchasedCredits(store, checkout.bakeryId, `pack:${sessionId}`, checkout.credits, now)
    await store.saveCheckout({
      ...checkout,
      status: 'paid',
      stripeCheckoutId: sessionId || checkout.stripeCheckoutId,
      stripePaymentIntentId: asString(session.payment_intent) || checkout.stripePaymentIntentId,
      updatedAt: now.toISOString(),
    })
  }
  return { bakeryId: checkout.bakeryId, ignored: false }
}

async function applySubscription(store: BillingStore, subscription: StripeObject, now: Date) {
  const metadata = asRecord(subscription.metadata)
  const bakeryId = asString(metadata.doughforge_bakery)
  const customerId = asString(subscription.customer)
  const subscriptionId = asString(subscription.id)
  const existing = await accountFor(store, bakeryId, customerId, subscriptionId)
  if (!existing && !bakeryId) return { bakeryId: '', ignored: true }
  const items = asRecord(subscription.items)
  const data = Array.isArray(items.data) ? items.data : []
  const first = asRecord(data[0])
  const price = asRecord(first.price)
  const mapped = planFromPriceId(asString(price.id) || asString(first.price))
  const status = asSubscriptionStatus(asString(subscription.status))
  const start = asNumber(subscription.start_date) || asNumber(subscription.billing_cycle_anchor)
  const anchor = start ? new Date(start * 1000).toISOString() : existing?.subscriptionAnchor || now.toISOString()
  const account: BillingAccount = {
    id: existing?.id ?? randomUUID(),
    bakeryId: existing?.bakeryId || bakeryId,
    stripeCustomerId: customerId || existing?.stripeCustomerId || '',
    stripeSubscriptionId: subscriptionId,
    planKey: mapped?.planKey ?? existing?.planKey ?? '',
    interval: mapped?.interval ?? existing?.interval ?? '',
    subscriptionStatus: status,
    subscriptionAnchor: existing?.subscriptionAnchor || anchor,
    createdAt: existing?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  }
  await saveAccount(store, account)
  if (paidPlanActive(status) && account.planKey) {
    await refreshWalletPeriod(store, account.bakeryId, account.planKey, account.subscriptionAnchor, now)
  }
  return { bakeryId: account.bakeryId, ignored: false }
}

async function refundPack(store: BillingStore, charge: StripeObject, now: Date) {
  const paymentIntent = asString(charge.payment_intent)
  const checkout = await store.findCheckoutByPaymentIntent(paymentIntent)
  if (!checkout || checkout.status === 'refunded') return { bakeryId: checkout?.bakeryId ?? '', ignored: !checkout }
  await reversePurchasedCredits(store, checkout.bakeryId, `refund:${asString(charge.id) || paymentIntent}`, checkout.credits, now)
  await store.saveCheckout({ ...checkout, status: 'refunded', updatedAt: now.toISOString() })
  return { bakeryId: checkout.bakeryId, ignored: false }
}

export async function processStripeEvent(store: BillingStore, event: StripeObject, now = new Date()) {
  const type = asString(event.type)
  const object = asRecord(asRecord(event.data).object)
  switch (type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (asString(object.mode) === 'payment') return fulfillPack(store, object, now)
      if (asString(object.mode) === 'subscription') {
        return applySubscription(store, {
          id: object.subscription,
          customer: object.customer,
          status: 'active',
          metadata: object.metadata,
          items: { data: [] },
          start_date: Math.floor(now.getTime() / 1000),
        }, now)
      }
      return { bakeryId: '', ignored: true }
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const checkout = await store.findCheckoutByStripeId(asString(object.id))
      if (!checkout || checkout.status === 'paid') return { bakeryId: checkout?.bakeryId ?? '', ignored: true }
      await store.saveCheckout({
        ...checkout,
        status: type.endsWith('expired') ? 'expired' : 'failed',
        updatedAt: now.toISOString(),
      })
      return { bakeryId: checkout.bakeryId, ignored: false }
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return applySubscription(store, object, now)
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const subscriptionId = asString(object.subscription)
      const account = await accountFor(store, asString(asRecord(object.metadata).doughforge_bakery), asString(object.customer), subscriptionId)
      if (!account) return { bakeryId: '', ignored: true }
      if (type === 'invoice.paid' && account.planKey) {
        await refreshWalletPeriod(store, account.bakeryId, account.planKey, account.subscriptionAnchor, now)
      }
      if (type === 'invoice.payment_failed') {
        await saveAccount(store, { ...account, subscriptionStatus: 'past_due' })
      }
      return { bakeryId: account.bakeryId, ignored: false }
    }
    case 'charge.refunded':
    case 'charge.dispute.created':
      return refundPack(store, object, now)
    case 'radar.early_fraud_warning.created':
      return { bakeryId: '', ignored: true }
    default:
      return { bakeryId: '', ignored: true }
  }
}
