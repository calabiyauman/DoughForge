import { buildIngredientNeeds } from '@/lib/workspace/inventory'
import type { Bakery, Ingredient, Location, ProductionList, Recipe, RequestStatus, ShopRequest } from '@/lib/workspace/types'

const PRODUCTION_STATUSES: readonly RequestStatus[] = ['confirmed', 'ready']

export function buildProductionList(
  bakery: Bakery,
  requests: ShopRequest[],
  date: string,
  recipes: Recipe[] = [],
  ingredients: Ingredient[] = [],
  locationId = '',
  locations: Location[] = []
): ProductionList {
  const selected = locations.find((location) => location.id === locationId)
  const orders = requests
    .filter((request) => (
      request.preferredDate === date
      && PRODUCTION_STATUSES.includes(request.status)
      && (!locationId || request.locationId === locationId)
    ))
    .sort((left, right) => left.customerName.localeCompare(right.customerName) || left.createdAt.localeCompare(right.createdAt))
    .map((request) => ({
      id: request.id,
      customerName: request.customerName,
      fulfillment: request.fulfillment,
      locationId: request.locationId,
      locationName: request.locationName || 'Unspecified location',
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

  const items = [...quantities.values()].sort((left, right) => left.name.localeCompare(right.name))
  const needs = buildIngredientNeeds(items, recipes, ingredients)
  return {
    date,
    timezone: bakery.timezone,
    bakeryName: bakery.name,
    locationId: selected?.id ?? '',
    locationName: selected ? `${selected.name} · ${selected.city}, ${selected.region}` : 'All locations',
    items,
    orders,
    ingredients: needs.ingredients,
    missingRecipes: needs.missingRecipes,
  }
}
