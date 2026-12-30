import type { Invoice, ShopRequest } from '@/lib/workspace/types'

// Values describe order records, not profit or independently verified transactions.
export function shopOrderSummary(requests: ShopRequest[], invoices: Invoice[]) {
  const orders = requests.filter(row => ['confirmed', 'ready', 'completed'].includes(row.status))
  const included = new Set(orders.map(row => row.id))
  const recorded = invoices.filter(invoice => included.has(invoice.requestId) && invoice.status !== 'void')
  const rows = new Map<string, { location: string; productId: string; product: string; units: number; subtotalCents: number; orders: Set<string> }>()
  for (const order of orders) {
    const location = order.locationName || 'Location not recorded'
    for (const item of order.items) {
      const key = JSON.stringify([location, item.catalogItemId, item.name])
      const row = rows.get(key) ?? { location, productId: item.catalogItemId, product: item.name, units: 0, subtotalCents: 0, orders: new Set<string>() }
      row.units += item.quantity
      row.subtotalCents += item.quantity * item.unitPriceCents
      row.orders.add(order.id)
      rows.set(key, row)
    }
  }
  return {
    orderCount: orders.length,
    orderValueCents: orders.reduce((sum, order) => sum + order.estimatedSubtotalCents + order.estimatedDeliveryFeeCents, 0),
    recordedPaymentCents: recorded.reduce((sum, invoice) => sum + invoice.depositRecordedCents, 0),
    rows: [...rows.values()].map(({ orders: ids, ...row }) => ({ ...row, orders: ids.size })).sort((a, b) => b.subtotalCents - a.subtotalCents),
  }
}
