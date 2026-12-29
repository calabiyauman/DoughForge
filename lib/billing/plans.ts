import { PLAN_CATALOG, plans, type PlanKey } from '@/lib/billing/sandboxCatalog'
import type { BillingInterval, SubscriptionStatus } from '@/lib/billing/types'

export function planFromPriceId(priceId: string): { planKey: PlanKey; interval: BillingInterval; creditsPerMonth: number } | null {
  const match = plans.find(plan => plan.id === priceId)
  if (!match) return null
  return { planKey: match.key, interval: match.interval, creditsPerMonth: match.creditsPerMonth }
}

export function planName(planKey: PlanKey | ''): string {
  return PLAN_CATALOG.find(plan => plan.key === planKey)?.name ?? ''
}

export function asSubscriptionStatus(value: string | undefined): SubscriptionStatus {
  switch (value) {
    case 'incomplete':
    case 'incomplete_expired':
      return 'incomplete'
    case 'active':
    case 'trialing':
      return 'active'
    case 'past_due':
      return 'past_due'
    case 'canceled':
    case 'cancelled':
      return 'canceled'
    case 'unpaid':
      return 'unpaid'
    case undefined:
    case '':
    case 'none':
      return 'none'
    default:
      return 'none'
  }
}

export function paidPlanActive(status: SubscriptionStatus): boolean {
  switch (status) {
    case 'active':
      return true
    case 'none':
    case 'incomplete':
    case 'past_due':
    case 'canceled':
    case 'unpaid':
      return false
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}
