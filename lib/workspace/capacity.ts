import type { CatalogItem, Location, RequestStatus, ShopRequest } from '@/lib/workspace/types'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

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

export function remainingDailyItems(requests: ShopRequest[], date: string, locationId: string, limit: number, ignoreRequestId?: string): number | null {
  if (!limit) return null
  const reserved = requests.filter(request => request.preferredDate === date && RESERVED_STATUSES.includes(request.status)
    && request.id !== ignoreRequestId && requestCountsTowardLocation(request, locationId))
    .reduce((sum, request) => sum + request.items.reduce((total, item) => total + item.quantity, 0), 0)
  return Math.max(0, limit - reserved)
}

export function requestFitsDailyLimit(request: ShopRequest, existing: ShopRequest[], dailyLimit: number): boolean {
  const remaining = remainingDailyItems(existing, request.preferredDate, request.locationId, dailyLimit, request.id)
  return remaining === null || request.items.reduce((sum, item) => sum + item.quantity, 0) <= remaining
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

function requestKey(request: ShopRequest, fallbackLocation: string): string {
  const items = request.items.map(item => `${item.catalogItemId}:${item.quantity}`).sort().join('|')
  return [request.email.toLowerCase(), request.preferredDate, request.fulfillment, request.locationId || fallbackLocation, items].join('|')
}

function reservationProduct(item: CatalogItem): string {
  return JSON.stringify([item.name, item.priceCents, item.updatedAt, item.listedOnShop, item.seasonal, item.fulfillment,
    item.leadTimeHours, item.dailyCapacity, Object.entries(item.locationCapacities).sort(([a], [b]) => a.localeCompare(b)),
    item.pricingType, item.availableWeekdays, item.availableFrom, item.availableUntil, item.orderBy])
}

// Called inside the store's atomic reservation operation, with fresh catalog and orders.
export function capacityCheckedRequest(request: ShopRequest, catalog: CatalogItem[], expected: CatalogItem[], existing: ShopRequest[], allowWaitlist: boolean, dailyLimit = 0, autoConfirm = false): ShopRequest {
  for (const line of request.items) {
    const current = catalog.find(item => item.id === line.catalogItemId)
    const previous = expected.find(item => item.id === line.catalogItemId)
    if (!current || !previous || reservationProduct(current) !== reservationProduct(previous) || current.priceCents !== line.unitPriceCents || current.name !== line.name) {
      throw new WorkspaceValidationError(['A product changed. Reload the shop and review your request.'])
    }
  }
  const key = requestKey(request, request.locationId)
  if (existing.some(other => ['requested', 'waitlisted', 'confirmed', 'ready'].includes(other.status) && requestKey(other, request.locationId) === key)) {
    throw new WorkspaceValidationError(['A matching request is already on file. Contact the bakery to change it.'])
  }
  const fits = requestFitsCapacity(catalog, existing, request) && requestFitsDailyLimit(request, existing, dailyLimit)
  if (!fits && !allowWaitlist) throw new WorkspaceValidationError(['This date is at capacity. Choose another date or opt in to the waitlist.'])
  return { ...request, status: fits ? autoConfirm ? 'confirmed' : 'requested' : 'waitlisted' }
}

export function canAutoConfirmFixed(request: ShopRequest, catalog: CatalogItem[], enabled: boolean): boolean {
  return enabled && request.fulfillment === 'pickup' && request.items.length > 0
    && request.items.every(line => catalog.some(item => item.id === line.catalogItemId && item.pricingType === 'fixed'))
}
