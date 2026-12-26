import type { CatalogItem, RequestStatus, ShopRequest } from '@/lib/workspace/types'

const RESERVED_STATUSES: readonly RequestStatus[] = ['requested', 'confirmed', 'ready', 'completed']

export function reservedQuantity(
  requests: ShopRequest[],
  catalogItemId: string,
  preferredDate: string,
  ignoreRequestId?: string
): number {
  return requests
    .filter((request) => request.preferredDate === preferredDate && RESERVED_STATUSES.includes(request.status) && request.id !== ignoreRequestId)
    .flatMap((request) => request.items)
    .filter((entry) => entry.catalogItemId === catalogItemId)
    .reduce((total, entry) => total + entry.quantity, 0)
}

export function requestFitsCapacity(
  catalog: CatalogItem[],
  requests: ShopRequest[],
  request: Pick<ShopRequest, 'id' | 'preferredDate' | 'items'>
): boolean {
  return request.items.every((line) => {
    const item = catalog.find((entry) => entry.id === line.catalogItemId)
    if (!item || item.dailyCapacity <= 0) return true
    return reservedQuantity(requests, item.id, request.preferredDate, request.id) + line.quantity <= item.dailyCapacity
  })
}
