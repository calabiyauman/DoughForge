import type { CatalogItem, Location, RequestStatus, ShopRequest } from '@/lib/workspace/types'

const RESERVED_STATUSES: readonly RequestStatus[] = ['requested', 'confirmed', 'ready', 'completed']

export function normalizeLocationCapacities(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const capacities: Record<string, number> = {}
  for (const [locationId, raw] of Object.entries(value as Record<string, unknown>)) {
    const numeric = typeof raw === 'number' ? raw : Number(raw)
    if (!locationId || !Number.isInteger(numeric) || numeric < 0 || numeric > 10000) continue
    capacities[locationId] = numeric
  }
  return capacities
}

export function dailyCapacityForLocation(item: CatalogItem, locationId: string): number {
  if (locationId && Object.prototype.hasOwnProperty.call(item.locationCapacities, locationId)) {
    return item.locationCapacities[locationId]
  }
  return item.dailyCapacity
}

export function expandLocationCapacities(item: CatalogItem, locations: Location[]): Record<string, number> {
  const capacities: Record<string, number> = {}
  for (const location of locations) {
    capacities[location.id] = dailyCapacityForLocation(item, location.id)
  }
  return capacities
}

export function sanitizeLocationCapacities(
  capacities: Record<string, number>,
  locations: Location[],
  fallback: number
): Record<string, number> {
  const allowed = new Set(locations.map((location) => location.id))
  const next: Record<string, number> = {}
  for (const location of locations) {
    const value = capacities[location.id]
    next[location.id] = Number.isInteger(value) ? value : fallback
  }
  for (const [locationId, value] of Object.entries(capacities)) {
    if (allowed.has(locationId) && Number.isInteger(value)) {
      next[locationId] = value
    }
  }
  return next
}

function requestCountsTowardLocation(request: ShopRequest, locationId: string): boolean {
  if (!request.locationId) return true
  return request.locationId === locationId
}

export function reservedQuantity(
  requests: ShopRequest[],
  catalogItemId: string,
  preferredDate: string,
  locationId: string,
  ignoreRequestId?: string
): number {
  return requests
    .filter((request) => (
      request.preferredDate === preferredDate
      && RESERVED_STATUSES.includes(request.status)
      && request.id !== ignoreRequestId
      && requestCountsTowardLocation(request, locationId)
    ))
    .flatMap((request) => request.items)
    .filter((entry) => entry.catalogItemId === catalogItemId)
    .reduce((total, entry) => total + entry.quantity, 0)
}

// Oldest first, each promotion taking its share before the next is checked.
export function waitlistPromotions(catalog: CatalogItem[], requests: ShopRequest[], preferredDate: string): ShopRequest[] {
  let current = requests
  return requests
    .filter((request) => request.status === 'waitlisted' && request.preferredDate === preferredDate)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .filter((request) => {
      if (!requestFitsCapacity(catalog, current, request)) return false
      current = current.map((entry) => entry.id === request.id ? { ...entry, status: 'requested' } : entry)
      return true
    })
}

export function requestFitsCapacity(
  catalog: CatalogItem[],
  requests: ShopRequest[],
  request: Pick<ShopRequest, 'id' | 'preferredDate' | 'items' | 'locationId'>
): boolean {
  return request.items.every((line) => {
    const item = catalog.find((entry) => entry.id === line.catalogItemId)
    const capacity = item ? dailyCapacityForLocation(item, request.locationId) : 0
    if (!item || capacity <= 0) return true
    return reservedQuantity(requests, item.id, request.preferredDate, request.locationId, request.id) + line.quantity <= capacity
  })
}
