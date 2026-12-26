import type { Bakery, ProductionList, RequestStatus, ShopRequest } from '@/lib/workspace/types'

const PRODUCTION_STATUSES: readonly RequestStatus[] = ['confirmed', 'ready']

export function buildProductionList(bakery: Bakery, requests: ShopRequest[], date: string): ProductionList {
  const orders = requests
    .filter((request) => request.preferredDate === date && PRODUCTION_STATUSES.includes(request.status))
    .sort((left, right) => left.customerName.localeCompare(right.customerName) || left.createdAt.localeCompare(right.createdAt))
    .map((request) => ({
      id: request.id,
      customerName: request.customerName,
      fulfillment: request.fulfillment,
      status: request.status,
      notes: request.notes,
      items: request.items,
    }))

  const quantities = new Map<string, { catalogItemId: string; name: string; quantity: number }>()
  for (const order of orders) {
    for (const item of order.items) {
      const current = quantities.get(item.catalogItemId) ?? { catalogItemId: item.catalogItemId, name: item.name, quantity: 0 }
      current.quantity += item.quantity
      quantities.set(item.catalogItemId, current)
    }
  }

  return {
    date,
    timezone: bakery.timezone,
    bakeryName: bakery.name,
    items: [...quantities.values()].sort((left, right) => left.name.localeCompare(right.name)),
    orders,
  }
}
