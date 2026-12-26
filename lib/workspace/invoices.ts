import type { Bakery, Invoice, InvoiceStatus, ShopRequest } from '@/lib/workspace/types'

export const INVOICE_RECORD_NOTE =
  'This invoice is a local bakery record. DoughForge does not charge cards or collect deposits.'

export function depositDueCents(totalCents: number, depositPercent: number): number {
  if (depositPercent <= 0) return 0
  return Math.round(totalCents * depositPercent / 100)
}

export function invoiceStatusFor(invoice: Pick<Invoice, 'totalCents' | 'depositDueCents' | 'depositRecordedCents' | 'status'>): InvoiceStatus {
  if (invoice.status === 'void') return 'void'
  if (invoice.depositRecordedCents >= invoice.totalCents && invoice.totalCents > 0) return 'recorded_paid'
  if (invoice.depositDueCents > 0 && invoice.depositRecordedCents >= invoice.depositDueCents) return 'deposit_recorded'
  return 'open'
}

export function buildInvoiceFromRequest(bakery: Bakery, request: ShopRequest, now: string, id: string): Invoice {
  const totalCents = request.estimatedSubtotalCents + request.estimatedDeliveryFeeCents
  const depositPercent = bakery.storefront.depositPercent
  const due = depositDueCents(totalCents, depositPercent)
  return {
    id,
    bakeryId: bakery.id,
    requestId: request.id,
    customerName: request.customerName,
    items: request.items,
    subtotalCents: request.estimatedSubtotalCents,
    deliveryFeeCents: request.estimatedDeliveryFeeCents,
    totalCents,
    depositPercent,
    depositDueCents: due,
    depositRecordedCents: 0,
    balanceDueCents: totalCents,
    status: 'open',
    note: INVOICE_RECORD_NOTE,
    createdAt: now,
    updatedAt: now,
  }
}

export function applyRecordedDeposit(invoice: Invoice, amountCents: number, now: string): Invoice {
  const depositRecordedCents = invoice.depositRecordedCents + amountCents
  const next = {
    ...invoice,
    depositRecordedCents,
    balanceDueCents: Math.max(0, invoice.totalCents - depositRecordedCents),
    updatedAt: now,
  }
  return {
    ...next,
    status: invoiceStatusFor(next),
  }
}
