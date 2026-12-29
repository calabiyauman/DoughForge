import type { PlanKey } from '@/lib/billing/sandboxCatalog'

export const BILLING_INTERVALS = ['month', 'year'] as const
export type BillingInterval = (typeof BILLING_INTERVALS)[number]

export const SUBSCRIPTION_STATUSES = ['none', 'incomplete', 'active', 'past_due', 'canceled', 'unpaid'] as const
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

export const LEDGER_KINDS = [
  'grant_included',
  'grant_purchased',
  'reserve',
  'capture',
  'release',
  'refund',
  'reset',
] as const
export type LedgerKind = (typeof LEDGER_KINDS)[number]

export const RESERVATION_STATUSES = ['reserved', 'captured', 'released'] as const
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]

export const CHECKOUT_STATUSES = ['reserved', 'open', 'paid', 'expired', 'failed', 'refunded'] as const
export type CheckoutStatus = (typeof CHECKOUT_STATUSES)[number]

export const WEBHOOK_STATUSES = ['received', 'processed', 'ignored', 'failed'] as const
export type WebhookStatus = (typeof WEBHOOK_STATUSES)[number]

export type BillingAccount = {
  id: string
  bakeryId: string
  stripeCustomerId: string
  stripeSubscriptionId: string
  planKey: PlanKey | ''
  interval: BillingInterval | ''
  subscriptionStatus: SubscriptionStatus
  subscriptionAnchor: string
  createdAt: string
  updatedAt: string
}

export type CreditWalletRecord = {
  id: string
  bakeryId: string
  planKey: PlanKey | ''
  includedRemaining: number
  purchasedRemaining: number
  reservedIncluded: number
  reservedPurchased: number
  periodStart: string
  periodEnd: string
  periodUsed: number
  monthlyUsageCap: number | null
  extraSpendLimitCents: number
  periodPackSpendCents: number
  version: number
  suspended: boolean
  updatedAt: string
}

export type CreditLedgerEntry = {
  id: string
  bakeryId: string
  kind: LedgerKind
  actionId: string
  pricingRevision: string
  actionCategory: string
  credits: number
  fromIncluded: number
  fromPurchased: number
  providerCostCents: number | null
  createdAt: string
}

export type CreditReservation = {
  id: string
  bakeryId: string
  actionId: string
  actionCategory: string
  credits: number
  fromIncluded: number
  fromPurchased: number
  status: ReservationStatus
  expiresAt: string
  createdAt: string
  updatedAt: string
}

export type CreditPackCheckout = {
  id: string
  bakeryId: string
  quantity: number
  chargeCents: number
  credits: number
  status: CheckoutStatus
  stripeCheckoutId: string
  stripePaymentIntentId: string
  createdAt: string
  updatedAt: string
}

export type StripeWebhookRecord = {
  id: string
  type: string
  bakeryId: string
  status: WebhookStatus
  createdAt: string
  processedAt: string
}

export type BakeryBillingView = {
  planKey: PlanKey | ''
  planName: string
  interval: BillingInterval | ''
  subscriptionStatus: SubscriptionStatus
  periodStart: string
  periodEnd: string
  includedRemaining: number
  purchasedRemaining: number
  includedAllowance: number
  periodUsed: number
  monthlyUsageCap: number | null
  extraSpendLimitCents: number
  periodPackSpendCents: number
  remainingBudgetCents: number
  lowBalance: boolean
  suspended: boolean
  meteringEnabled: boolean
  packCheckoutEnabled: boolean
  canChangeBudget: boolean
  activity: Array<Pick<CreditLedgerEntry, 'id' | 'kind' | 'actionCategory' | 'credits' | 'createdAt'>>
}
