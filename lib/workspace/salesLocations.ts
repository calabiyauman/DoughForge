import { locationLabel } from '@/lib/workspace/locations'
import type { Location, SalesRow } from '@/lib/workspace/types'

// Where each imported sale was made.

// Rows with no location, and rows from locations that were since removed from the bakery profile.
export const NO_LOCATION = 'none'
export const REMOVED_LOCATION = 'removed'
export const NO_LOCATION_NAME = 'No location recorded'
export const REMOVED_LOCATION_NAME = 'Locations you removed'

export interface SalesPlace {
  id: string
  name: string
}

// With one location there is nothing to tell apart, so older rows count as that one.
export function onlyLocation(locations: ReadonlyArray<Pick<Location, 'id'>>): string | undefined {
  return locations.length === 1 ? locations[0].id : undefined
}

export function salePlace(row: Pick<SalesRow, 'locationId'>, locations: ReadonlyArray<Pick<Location, 'id'>>): string {
  const id = row.locationId || onlyLocation(locations)
  if (!id) return NO_LOCATION
  return locations.some((location) => location.id === id) ? id : REMOVED_LOCATION
}

export function locationNames(locations: Location[]): SalesPlace[] {
  return locations.map((location) => ({
    id: location.id, name: locations.filter(({ name }) => name === location.name).length > 1 ? locationLabel(location) : location.name,
  }))
}

// Every place these sales can be split into. Empty when there is only one.
export function salesPlaces(sales: SalesRow[], locations: Location[]): SalesPlace[] {
  const used = new Set(sales.map((row) => salePlace(row, locations)))
  const places = [
    ...locationNames(locations),
    ...(used.has(REMOVED_LOCATION) ? [{ id: REMOVED_LOCATION, name: REMOVED_LOCATION_NAME }] : []),
    ...(used.has(NO_LOCATION) ? [{ id: NO_LOCATION, name: NO_LOCATION_NAME }] : []),
  ]
  return places.length > 1 ? places : []
}

// The location a saved row is known to be from. Empty when it isn't known, or was removed from the profile.
export function knownPlace(row: Pick<SalesRow, 'locationId'>, locations: Location[]): string {
  const place = salePlace(row, locations)
  return place === NO_LOCATION || place === REMOVED_LOCATION ? '' : place
}

// Chosen instead of a location to leave those rows of a file out.
export const LEAVE_OUT = 'leave-out'

export interface EarlierImport {
  // Every row of one import was saved at the same moment.
  importedAt: string
  rows: number
  revenueCents: number
  from: string
  to: string
  // A location, or empty when it has none or more than one.
  place: string
  placeNames: string[]
  // Why its location can't be set here. Empty when it can.
  fixed: string
}

export function earlierImports(sales: SalesRow[], locations: Location[]): EarlierImport[] {
  if (locations.length < 2) return []
  const names = new Map(locationNames(locations).map(({ id, name }) => [id, name]))
  const groups = new Map<string, SalesRow[]>()
  for (const row of sales) {
    const rows = groups.get(row.importedAt)
    if (rows) rows.push(row)
    else groups.set(row.importedAt, [row])
  }
  return Array.from(groups, ([importedAt, rows]) => {
    const used = Array.from(new Set(rows.map(row => salePlace(row, locations))))
    return {
      importedAt, rows: rows.length, revenueCents: rows.reduce((sum, row) => sum + row.revenueCents, 0),
      from: rows.map(row => row.periodStart ?? row.soldOn).sort()[0], to: rows.map(row => row.soldOn).sort()[rows.length - 1],
      place: used.length === 1 && names.has(used[0]) ? used[0] : '',
      placeNames: used.map(id => names.get(id) ?? (id === REMOVED_LOCATION ? REMOVED_LOCATION_NAME : NO_LOCATION_NAME)),
      fixed: rows.some(row => row.origin === 'square') ? 'These came from Square, which can cover more than one location, so they can’t be moved together.'
        : new Set(rows.map(row => row.importKey)).size > 1 ? 'Two files were saved at the same moment, so they can’t be told apart.'
          : used.length > 1 ? 'This file covers more than one location, so it can’t be moved as one.' : '',
    }
  }).sort((a, b) => b.importedAt.localeCompare(a.importedAt))
}
