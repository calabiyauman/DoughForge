import { createHash } from 'node:crypto'
import { addCalendarDays } from '@/lib/trends/dates'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { sumQuantity } from '@/lib/workspace/sales'
import {
  DATE_ORDERS, readSalesFile, SALES_FIELDS,
  type DateOrder, type ParsedSale, type RejectedSale, type SalesFile, type SalesFileOptions, type SalesMapping,
} from '@/lib/workspace/salesCsv'
import { earlierImports, knownPlace, LEAVE_OUT, locationNames, onlyLocation, type SalesPlace } from '@/lib/workspace/salesLocations'
import type { Location, SalesRow } from '@/lib/workspace/types'

const LISTED = 50
const MAX_LOCATION_NAMES = 50

export interface SalesImportInput {
  csv: string
  options: SalesFileOptions
  // The whole file's location, or one for each location name in it. Used when a bakery has more than one.
  locationId?: string
  locationNames?: Array<{ name: string; locationId: string }>
  includeSuspected: boolean
  confirm: string
}

export type NewSalesRow = Omit<SalesRow, 'bakeryId' | 'importedAt'>
type SaleSummary = Pick<ParsedSale, 'row' | 'itemName' | 'quantity' | 'revenueCents' | 'soldOn'>

export interface SalesImportPreview {
  ready: boolean
  columns: SalesFile['columns']
  mapping: SalesMapping
  missing: SalesFile['missing']
  dateOrder: SalesFile['dateOrder']
  period: SalesFile['period']
  rowGroups: SalesFile['rowGroups']
  possibleTotals: { needed: boolean; rows: SaleSummary[] }
  location: {
    needed: boolean
    // Empty when the bakery has no more than one location, because there is nothing to ask.
    choices: SalesPlace[]
    selected: string
    // The names in the file's location column. A blank name is rows with none.
    names: Array<{ name: string; rows: number; locationId: string }>
  }
  // How the new rows divide between locations.
  byLocation: Array<{ name: string; count: number; quantity: number; revenueCents: number }>
  notes: string[]
  totalRows: number
  accepted: number
  refunds: number
  rejected: { count: number; rows: RejectedSale[] }
  dates: { from: string; to: string } | null
  totals: { quantity: number; revenueCents: number }
  duplicates: number
  suspected: { count: number; included: boolean; rows: SaleSummary[] }
  toImport: { count: number; quantity: number; revenueCents: number }
  sample: SaleSummary[]
  // Matches this exact file, these choices and this result. The import request must repeat it.
  confirm: string
}

function hash(...parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}

function nameKey(value: string): string {
  return value.trim().toLowerCase()
}

// Identical sales are numbered in the order they appear, so two real sales in one
// file keep two keys, while the same two sales in a later file produce the same keys.
// Everything is hashed with the bakery ID: no transaction ID is stored.
function keysFor(bakeryId: string, sales: ReadonlyArray<Omit<ParsedSale, 'row' | 'refund'>>): string[] {
  const seen = new Map<string, number>()
  return sales.map(sale => {
    // Amounts are left out for identified sales: choosing gross instead of net
    // sales for the same transactions must not count them again.
    const base = sale.source
      ? `txn_${hash(bakeryId, sale.source, sale.soldOn, nameKey(sale.itemName), sale.quantity)}`
      : `row_${hash(bakeryId, sale.periodStart ?? '', sale.soldOn, nameKey(sale.itemName), sale.quantity, sale.revenueCents)}`
    const occurrence = (seen.get(base) ?? 0) + 1
    seen.set(base, occurrence)
    return `${base}_${occurrence}`
  })
}

function summary({ row, itemName, quantity, revenueCents, soldOn }: ParsedSale): SaleSummary {
  return { row, itemName, quantity, revenueCents, soldOn }
}

function totals(sales: ParsedSale[]) {
  return { quantity: sumQuantity(sales), revenueCents: sales.reduce((sum, sale) => sum + sale.revenueCents, 0) }
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`
}

// Sales from two known, different locations are never the same sale.
function mayBeSamePlace(sale: ParsedSale, row: SalesRow, locations: Location[]): boolean {
  const place = knownPlace(row, locations)
  return !place || !sale.locationId || place === sale.locationId
}

function sharesSavedDates(sale: ParsedSale, saved: Map<string, SalesRow[]>, locations: Location[]): boolean {
  const start = sale.periodStart ?? sale.soldOn
  return (saved.get(nameKey(sale.itemName)) ?? []).some(row =>
    (row.periodStart ?? row.soldOn) <= sale.soldOn && row.soldOn >= start && mayBeSamePlace(sale, row, locations)
    // Separate transactions on the same day are normal, but only when both sides came from the
    // same place. A file's IDs may not be the ones Square's connection uses for the same sale.
    && !(sale.source && row.id.startsWith('txn_') && row.origin === sale.origin))
}

// What the file said about each saved sale, without its location. Rows saved before previews
// existed have random IDs, so rebuild what their keys would be.
function savedByKey(bakeryId: string, stored: SalesRow[]): Map<string, SalesRow[]> {
  const byKey = new Map<string, SalesRow[]>()
  const add = (key: string, row: SalesRow) => {
    const rows = byKey.get(key)
    if (rows) rows.push(row)
    else byKey.set(key, [row])
  }
  for (const row of stored) {
    const key = row.importKey && /^(?:txn|row)_[0-9a-f]+_\d+/.exec(row.id)?.[0]
    if (key) add(key, row)
  }
  numberedByPlace(bakeryId, stored.filter(row => !row.importKey).map(row => ({ ...row, source: '' }))).forEach(({ key, sale }) => add(key, sale))
  return byKey
}

// Two locations can sell the same thing on the same day, so each one numbers its own identical sales.
function numberedByPlace<T extends Omit<ParsedSale, 'row' | 'refund'>>(bakeryId: string, sales: T[]): Array<{ key: string; sale: T }> {
  const numbered = new Array<{ key: string; sale: T }>(sales.length)
  for (const place of Array.from(new Set(sales.map(sale => sale.locationId)))) {
    const own = sales.flatMap((sale, index) => sale.locationId === place ? [index] : [])
    keysFor(bakeryId, own.map(index => sales[index])).forEach((key, index) => { numbered[own[index]] = { key, sale: sales[own[index]] } })
  }
  return numbered
}

// Each sale already has its location. The import key and the matching leave it out, so the same file is
// recognised whether or not its sales had a location when they were saved.
export function planSales(bakeryId: string, sales: ParsedSale[], stored: SalesRow[], includeSuspected: boolean, locations: Location[]) {
  const importKey = hash(bakeryId, keysFor(bakeryId, sales).sort())
  const keys = numberedByPlace(bakeryId, sales).map(({ key }) => key)
  const ids = new Set(stored.map(row => row.id))
  const byKey = savedByKey(bakeryId, stored)
  // A row keeps its ID when its location is changed, so the ID wanted here can be taken by another location's sale.
  const free = (id: string): string => ids.has(id) ? free(`${id}x`) : id
  // Possible duplicates that were imported anyway, by this same file.
  const again = (key: string, place: string) => `again_${place ? hash(importKey, key, place) : hash(importKey, key)}`
  const placeKey = (locationId?: string) => locationId ? hash(bakeryId, locationId).slice(0, 16) : ''
  const allPlaces = ['', ...locations.map(({ id }) => placeKey(id))]
  const repeated = new Map<string, SalesRow[]>()
  for (const row of stored) {
    const id = row.id.startsWith('again_') && row.id.replace(/x+$/, '')
    if (id) repeated.set(id, [...(repeated.get(id) ?? []), row])
  }

  const rows: NewSalesRow[] = []
  const adding: ParsedSale[] = []
  const suspected: ParsedSale[] = []
  const matched = new Set<string>()
  let duplicates = 0
  // Correcting a Square location's time zone can move a sale to the day before or after.
  // The same order and line there is still the same sale.
  const neighbours = sales.some(sale => sale.origin)
    ? [-1, 1].map(days => keysFor(bakeryId, sales.map(sale => ({ ...sale, soldOn: addCalendarDays(sale.soldOn, days) }))))
    : []
  sales.forEach((sale, index) => {
    const key = keys[index]
    const same = (row: SalesRow) => knownPlace(row, locations) === (sale.locationId ?? '')
    const found = (byKey.get(key) ?? []).filter(row => mayBeSamePlace(sale, row, locations) || row.origin || sale.origin)
    const moved = found.length || !sale.origin ? undefined : neighbours.map(shifted => byKey.get(shifted[index])?.[0]).find(Boolean)
    // Square's order IDs are unique across an account, so they match whatever the location.
    const certain = moved ?? found.find(row => row.origin || sale.origin || (same(row) && (sale.source || row.importKey === importKey)))
    if (certain) { duplicates += 1; matched.add(certain.id); return }

    if (repeated.size && allPlaces.some(place => repeated.get(again(key, place))?.some(same))) { duplicates += 1; return }

    const place = sale.origin ? '' : placeKey(sale.locationId)
    let id = place ? `${key}_${place}` : key
    if (found.length) {
      // This could be a repeat, or a second identical sale.
      id = again(key, place)
      suspected.push(sale)
      if (!includeSuspected) return
    }
    adding.push(sale)
    rows.push({
      id: free(id), importKey, itemName: sale.itemName, quantity: sale.quantity, revenueCents: sale.revenueCents,
      soldOn: sale.soldOn, ...(sale.periodStart && { periodStart: sale.periodStart }), ...(sale.origin && { origin: sale.origin }),
      ...(sale.locationId && { locationId: sale.locationId }),
    })
  })
  const repeatedInFile = keys.filter(key => !key.endsWith('_1')).length
  return { rows, adding, suspected, duplicates, matched, importKey, repeatedInFile }
}

// Gives each sale one of the bakery's locations. With one location there is nothing to ask.
function placeSales(file: SalesFile, input: SalesImportInput, locations: Location[]) {
  const only = onlyLocation(locations)
  const found = Array.from(new Set(file.sales.map(sale => sale.location ?? '')))
  const labels = found.some(Boolean) ? found : []
  const notes: string[] = []
  const settled = (sales: ParsedSale[], left: RejectedSale[], location: Partial<SalesImportPreview['location']>) => ({
    sales, left, notes, location: { needed: false, choices: [], selected: '', names: [], ...location },
  })
  // Other questions about the file come first. The location column can't be read until they're answered.
  if (!locations.length || !file.sales.length) return settled(file.sales, [], {})
  if (only) {
    const named = labels.filter(Boolean)
    if (named.length > 1) {
      notes.push(`This file has sales from ${named.length} locations, and your bakery profile has one, so they would all be saved to it. If you have another location, add it to your bakery profile first.`)
    }
    return settled(file.sales.map(sale => ({ ...sale, locationId: only })), [], {})
  }

  const choices = locationNames(locations)
  if (!labels.length) {
    if (input.locationId && !choices.some(({ id }) => id === input.locationId)) throw new WorkspaceValidationError(['Choose one of your bakery’s locations.'])
    const selected = input.locationId ?? ''
    return settled(selected ? file.sales.map(sale => ({ ...sale, locationId: selected })) : [], [], { needed: !selected, choices, selected })
  }
  if (labels.length > MAX_LOCATION_NAMES) {
    throw new WorkspaceValidationError(['The location column has too many different values. Choose the column that names the location.'])
  }
  const names = labels.map(name => {
    const chosen = input.locationNames?.find(entry => entry.name === name)?.locationId
    if (chosen && chosen !== LEAVE_OUT && !choices.some(({ id }) => id === chosen)) throw new WorkspaceValidationError(['Choose one of your bakery’s locations.'])
    const alike = locations.filter(location => nameKey(location.name) === nameKey(name))
    return { name, rows: file.sales.filter(sale => (sale.location ?? '') === name).length, locationId: chosen ?? (alike.length === 1 ? alike[0].id : '') }
  })
  const needed = names.some(({ locationId }) => !locationId)
  const placed = file.sales.map(sale => ({ ...sale, locationId: names.find(({ name }) => name === (sale.location ?? ''))?.locationId }))
  return settled(
    needed ? [] : placed.filter(({ locationId }) => locationId !== LEAVE_OUT),
    placed.filter(({ locationId }) => locationId === LEAVE_OUT).map(({ row, location }) => ({ row, reason: location ? `You left out “${location}”.` : 'You left out rows with no location.' })),
    { needed, choices, names },
  )
}

export function planSalesImport(
  bakeryId: string, input: SalesImportInput, stored: SalesRow[], today: string, locations: Location[],
): { preview: SalesImportPreview; rows: NewSalesRow[] } {
  const file = readSalesFile(input.csv, input.options)
  const placed = placeSales(file, input, locations)
  const plan = planSales(bakeryId, placed.sales, stored, input.includeSuspected, locations)
  const saved = new Map<string, SalesRow[]>()
  for (const row of stored) {
    const name = nameKey(row.itemName)
    const rows = saved.get(name)
    if (rows) rows.push(row)
    else saved.set(name, [row])
  }
  const overlapping = plan.adding.filter(sale => sharesSavedDates(sale, saved, locations)).length
  const future = file.sales.filter(sale => sale.soldOn > today).length
  const notes = [...file.notes, ...placed.notes]
  const names = new Map(locationNames(locations).map(({ id, name }) => [id, name]))
  if (locations.length > 1 && plan.suspected.length) {
    const earlier = new Set(plan.suspected.map(sale => `${nameKey(sale.itemName)} ${sale.soldOn}`))
    if (stored.some(row => !knownPlace(row, locations) && earlier.has(`${nameKey(row.itemName)} ${row.soldOn}`))) {
      notes.push('Some of these sales match ones saved with no location. If they’re the same sales, leave them out and set the location under Earlier imports instead. Importing them again would count them twice.')
    }
  }
  const here = new Set(placed.sales.map(sale => sale.locationId ?? ''))
  const elsewhere = new Set(stored.filter(row => row.importKey === plan.importKey).map(row => knownPlace(row, locations)).filter(place => place && !here.has(place)))
  if (elsewhere.size && plan.adding.length) {
    notes.push(`A file with exactly these sales is already saved for ${Array.from(elsewhere, id => names.get(id)).join(' and ')}. Check that this is the right file for the location you chose.`)
  }
  if (plan.repeatedInFile) {
    notes.push(`${plural(plan.repeatedInFile, 'sale looks', 'sales look')} the same as another in this file. We kept them all because identical sales can be real.`)
  }
  if (overlapping) {
    notes.push(`${plural(overlapping, 'new row is', 'new rows are')} for an item that already has sales saved for the same date. If this file is an updated copy of an earlier export, importing it would count those sales twice.`)
  }
  const synced = stored.filter(row => row.origin === 'square' && !plan.matched.has(row.id))
  const syncedDays = Array.from(new Map(synced.map(row => [`${row.soldOn} ${row.locationId ?? ''}`, row])).values())
  const alsoSynced = plan.adding.filter(sale => syncedDays.some(row =>
    row.soldOn >= (sale.periodStart ?? sale.soldOn) && row.soldOn <= sale.soldOn && mayBeSamePlace(sale, row, locations))).length
  if (alsoSynced) {
    notes.push(`${plural(alsoSynced, 'new row covers', 'new rows cover')} a day already synced from Square. If this file is from Square, don’t import those days again: the sales would count twice.`)
  }
  if (future) notes.push(`${plural(future, 'row has', 'rows have')} a future date. Check the dates and date order.`)

  const starts = file.sales.map(sale => sale.periodStart ?? sale.soldOn).sort()
  const ends = file.sales.map(sale => sale.soldOn).sort()
  const rejected = [...file.rejected, ...placed.left].sort((a, b) => a.row - b.row)
  const ready = !file.missing.length && !file.dateOrder.needed && !file.rowGroups.needed && !file.possibleTotals.needed && !placed.location.needed
  const toImport = { count: plan.rows.length, ...totals(plan.adding) }
  const preview: SalesImportPreview = {
    ready, columns: file.columns, mapping: file.mapping, missing: file.missing, dateOrder: file.dateOrder,
    period: file.period, rowGroups: file.rowGroups,
    possibleTotals: { needed: file.possibleTotals.needed, rows: file.possibleTotals.rows.map(summary) },
    location: placed.location,
    byLocation: Array.from(names, ([id, name]) => {
      const sales = plan.adding.filter(sale => sale.locationId === id)
      return { name, count: sales.length, ...totals(sales) }
    }).filter(({ count }) => count),
    notes, totalRows: file.totalRows, accepted: file.sales.length - placed.left.length,
    refunds: file.sales.filter(sale => sale.refund).length,
    rejected: { count: rejected.length, rows: rejected.slice(0, LISTED) },
    dates: starts.length ? { from: starts[0], to: ends[ends.length - 1] } : null,
    totals: totals(file.sales), duplicates: plan.duplicates,
    suspected: { count: plan.suspected.length, included: input.includeSuspected, rows: plan.suspected.slice(0, LISTED).map(summary) },
    toImport, sample: plan.adding.slice(0, 10).map(summary),
    confirm: ready ? hash(
      bakeryId, plan.importKey, file.mapping, file.dateOrder.selected, file.period, input.includeSuspected,
      file.rowGroups.counted, rejected.length, plan.duplicates, plan.suspected.length, toImport, plan.rows.map(row => [row.id, row.locationId ?? '']),
    ) : '',
  }
  return { preview, rows: plan.rows }
}

// Throws when the import can't safely be given this location.
export function assertCanSetLocation(sales: SalesRow[], locations: Location[], importedAt: string, locationId: string) {
  const chosen = earlierImports(sales, locations).find(entry => entry.importedAt === importedAt)
  if (!chosen) throw new WorkspaceValidationError(['That import isn’t here any more. Refresh the page.'])
  if (!locations.some(({ id }) => id === locationId)) throw new WorkspaceValidationError(['Choose one of your bakery’s locations.'])
  if (chosen.fixed) throw new WorkspaceValidationError([chosen.fixed])
  const keys = new Set(sales.filter(row => row.importedAt === importedAt && row.importKey).map(row => row.importKey))
  if (sales.some(row => row.importedAt !== importedAt && row.importKey && keys.has(row.importKey) && knownPlace(row, locations) === locationId)) {
    throw new WorkspaceValidationError(['The same file is already saved for that location, so this would count its sales twice.'])
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError(['Choose a CSV file to import.'])
  }
  return value as Record<string, unknown>
}

function parseMapping(value: unknown): SalesMapping | undefined {
  if (value == null) return undefined
  const input = record(value)
  return Object.fromEntries(SALES_FIELDS.map(field => {
    const index = input[field] ?? null
    if (index !== null && (typeof index !== 'number' || !Number.isInteger(index) || index < 0)) {
      throw new WorkspaceValidationError(['Choose columns from this file.'])
    }
    return [field, index]
  })) as SalesMapping
}

function parsePeriod(value: unknown): SalesFileOptions['period'] {
  if (value == null) return undefined
  const { start, end } = record(value)
  if (typeof start !== 'string' || typeof end !== 'string' || !isCalendarDate(start) || !isCalendarDate(end)
    || start > end || start < '2000-01-01') {
    throw new WorkspaceValidationError(['Choose a real start and end date for this file.'])
  }
  return { start, end }
}

function parseList<T>(value: unknown, valid: (entry: unknown) => entry is T, max: number): T[] | undefined {
  if (value == null) return undefined
  if (!Array.isArray(value) || value.length > max || !value.every(valid)) throw new WorkspaceValidationError(['Choose rows from this file.'])
  return value
}

export function parseSalesLocation(value: unknown): { importedAt: string; locationId: string } {
  const { importedAt, locationId } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  if (typeof importedAt !== 'string' || !importedAt || typeof locationId !== 'string' || !locationId) {
    throw new WorkspaceValidationError(['Choose one of your bakery’s locations.'])
  }
  return { importedAt, locationId }
}

export function parseSalesImportInput(value: unknown): SalesImportInput {
  const input = record(value)
  if (typeof input.csv !== 'string' || !input.csv.trim()) {
    throw new WorkspaceValidationError(['Choose a CSV file to import.'])
  }
  if (input.dateOrder != null && !DATE_ORDERS.includes(input.dateOrder as DateOrder)) {
    throw new WorkspaceValidationError(['Choose a date order.'])
  }
  return {
    csv: input.csv,
    options: {
      mapping: parseMapping(input.mapping),
      dateOrder: (input.dateOrder ?? undefined) as DateOrder | undefined,
      period: parsePeriod(input.period),
      countRows: parseList(input.countRows, (entry): entry is string => typeof entry === 'string', 20),
      skipRows: parseList(input.skipRows, (entry): entry is number => Number.isInteger(entry), 10_000),
    },
    ...(typeof input.locationId === 'string' && input.locationId && { locationId: input.locationId }),
    ...(input.locationNames != null && {
      locationNames: parseList(input.locationNames, (entry): entry is { name: string; locationId: string } =>
        !!entry && typeof entry === 'object' && 'name' in entry && typeof entry.name === 'string' && 'locationId' in entry && typeof entry.locationId === 'string', MAX_LOCATION_NAMES),
    }),
    includeSuspected: input.includeSuspected === true,
    confirm: typeof input.confirm === 'string' ? input.confirm : '',
  }
}
