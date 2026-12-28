import type { SalesRow } from '@/lib/workspace/types'

// Money taken or given back in Square without choosing a product. Saved with no units,
// under names no product would have, so totals stay right and no product is credited.
export const CUSTOM_AMOUNT_SALE = 'Custom amount (no item)'
export const CUSTOM_AMOUNT_REFUND = 'Custom amount refund (no item)'

export function isCustomAmount({ itemName, origin }: Pick<SalesRow, 'itemName' | 'origin'>): boolean {
  return origin === 'square' && (itemName === CUSTOM_AMOUNT_SALE || itemName === CUSTOM_AMOUNT_REFUND)
}

// Totals exported for a longer period cannot be split into days, so they count
// only in a window that covers the whole period.
export function saleWithin(row: Pick<SalesRow, 'soldOn' | 'periodStart'>, startDate: string, endDate: string): boolean {
  return (row.periodStart ?? row.soldOn) >= startDate && row.soldOn <= endDate
}

export function salePartlyWithin(row: Pick<SalesRow, 'soldOn' | 'periodStart'>, startDate: string, endDate: string): boolean {
  return !saleWithin(row, startDate, endDate) && (row.periodStart ?? row.soldOn) <= endDate && row.soldOn >= startDate
}

// Fractional quantities (0.1 + 0.2) must not surface floating point noise.
export function roundQuantity(value: number): number {
  return Number(value.toFixed(4))
}

export function sumQuantity(rows: ReadonlyArray<{ quantity: number }>): number {
  return roundQuantity(rows.reduce((total, row) => total + row.quantity, 0))
}

export function formatCents(cents: number): string {
  return `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
