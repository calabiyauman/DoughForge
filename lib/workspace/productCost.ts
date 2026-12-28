import { formatCents } from '@/lib/workspace/sales'
import type { SalesLine } from '@/lib/workspace/types'

// The one name for price minus product cost. Reports, products and the assistant all use it.
export const LEFT_AFTER_COST = 'left after product cost'
export const PRODUCT_COST_NOTE = 'Left after product cost is the price minus the product cost you entered. It doesn’t take out labor, rent or fees unless you included them in that cost.'

export function leftAfterCost(priceCents: number | null, costCents: number | null): number | null {
  return priceCents === null || costCents === null ? null : priceCents - costCents
}

// Says which price it used, so today's price is never mistaken for what customers paid.
export function describeLeftAfterCost({ kind, priceCents, costCents, averagePriceCents }: Pick<SalesLine, 'kind' | 'priceCents' | 'costCents' | 'averagePriceCents'>): string {
  switch (kind) {
    case 'product': {
      const today = leftAfterCost(priceCents, costCents)
      if (priceCents === null || today === null) return 'No product cost saved'
      const earned = leftAfterCost(averagePriceCents, costCents)
      if (averagePriceCents === null || earned === null || averagePriceCents === priceCents) {
        return `${formatCents(today)} ${LEFT_AFTER_COST} on each, at your ${formatCents(priceCents)} price`
      }
      return `Sold for ${formatCents(averagePriceCents)} each on average, with ${formatCents(earned)} ${LEFT_AFTER_COST}. Your price now is ${formatCents(priceCents)}, which leaves ${formatCents(today)}.`
    }
    case 'other': return 'Not in your products'
    case 'custom': return 'Entered in Square without choosing a product'
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}