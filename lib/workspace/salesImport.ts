import { createHash } from 'node:crypto'
import { addCalendarDays } from '@/lib/trends/dates'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { sumQuantity } from '@/lib/workspace/sales'
import {
  DATE_ORDERS, readSalesFile, SALES_FIELDS,
  type DateOrder, type ParsedSale, type RejectedSale, type SalesFile, type SalesFileOptions, type SalesMapping,
} from '@/lib/workspace/salesCsv'
import type { SalesRow } from '@/lib/workspace/types'

const LISTED = 50

export interface SalesImportInput {
  csv: string
  options: SalesFileOptions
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

function sharesSavedDates(sale: ParsedSale, saved: Map<string, SalesRow[]>): boolean {
  const start = sale.periodStart ?? sale.soldOn
  return (saved.get(nameKey(sale.itemName)) ?? []).some(row =>
    (row.periodStart ?? row.soldOn) <= sale.soldOn && row.soldOn >= start
    // Separate transactions on the same day are normal, but only when both sides came from the
    // same place. A file's IDs may not be the ones Square's connection uses for the same sale.
    && !(sale.source && row.id.startsWith('txn_') && row.origin === sale.origin))
}

export function planSales(bakeryId: string, sales: ParsedSale[], stored: SalesRow[], includeSuspected: boolean) {
  const keys = keysFor(bakeryId, sales)
  const importKey = hash(bakeryId, [...keys].sort())
  const byId = new Map(stored.map(row => [row.id, row]))
  // Rows saved before previews existed have random IDs, so rebuild what their keys would be.
  const older = stored.filter(row => !row.importKey)
  const olderKeys = new Set(keysFor(bakeryId, older.map(row => ({ ...row, source: '' }))))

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
    let id = keys[index]
    const match = byId.get(id)
    const moved = match || !sale.origin ? undefined : neighbours.map(shifted => shifted[index]).find(key => byId.has(key))
    if (moved) { duplicates += 1; matched.add(moved); return }
    if (match && (sale.source || match.importKey === importKey)) { duplicates += 1; matched.add(id); return }
    if (match || (!sale.source && olderKeys.has(id))) {
      // Without a transaction ID this could be a repeat or a second identical sale.
      id = `again_${hash(importKey, id)}`
      if (byId.has(id)) { duplicates += 1; return }
      suspected.push(sale)
      if (!includeSuspected) return
    }
    adding.push(sale)
    rows.push({
      id, importKey, itemName: sale.itemName, quantity: sale.quantity, revenueCents: sale.revenueCents,
      soldOn: sale.soldOn, ...(sale.periodStart && { periodStart: sale.periodStart }), ...(sale.origin && { origin: sale.origin }),
    })
  })
  const repeatedInFile = keys.filter(key => !key.endsWith('_1')).length
  return { rows, adding, suspected, duplicates, matched, importKey, repeatedInFile }
}

export function planSalesImport(
  bakeryId: string, input: SalesImportInput, stored: SalesRow[], today: string,
): { preview: SalesImportPreview; rows: NewSalesRow[] } {
  const file = readSalesFile(input.csv, input.options)
  const plan = planSales(bakeryId, file.sales, stored, input.includeSuspected)
  const saved = new Map<string, SalesRow[]>()
  for (const row of stored) {
    const name = nameKey(row.itemName)
    const rows = saved.get(name)
    if (rows) rows.push(row)
    else saved.set(name, [row])
  }
  const overlapping = plan.adding.filter(sale => sharesSavedDates(sale, saved)).length
  const future = file.sales.filter(sale => sale.soldOn > today).length
  const notes = [...file.notes]
  if (plan.repeatedInFile) {
    notes.push(`${plural(plan.repeatedInFile, 'sale looks', 'sales look')} the same as another in this file. We kept them all because identical sales can be real.`)
  }
  if (overlapping) {
    notes.push(`${plural(overlapping, 'new row is', 'new rows are')} for an item that already has sales saved for the same date. If this file is an updated copy of an earlier export, importing it would count those sales twice.`)
  }
  const synced = new Set(stored.filter(row => row.origin === 'square' && !plan.matched.has(row.id)).map(row => row.soldOn))
  const alsoSynced = plan.adding.filter(sale => [...synced].some(day => day >= (sale.periodStart ?? sale.soldOn) && day <= sale.soldOn)).length
  if (alsoSynced) {
    notes.push(`${plural(alsoSynced, 'new row covers', 'new rows cover')} a day already synced from Square. If this file is from Square, don’t import those days again: the sales would count twice.`)
  }
  if (future) notes.push(`${plural(future, 'row has', 'rows have')} a future date. Check the dates and date order.`)

  const starts = file.sales.map(sale => sale.periodStart ?? sale.soldOn).sort()
  const ends = file.sales.map(sale => sale.soldOn).sort()
  const ready = !file.missing.length && !file.dateOrder.needed && !file.rowGroups.needed && !file.possibleTotals.needed
  const toImport = { count: plan.rows.length, ...totals(plan.adding) }
  const preview: SalesImportPreview = {
    ready, columns: file.columns, mapping: file.mapping, missing: file.missing, dateOrder: file.dateOrder,
    period: file.period, rowGroups: file.rowGroups,
    possibleTotals: { needed: file.possibleTotals.needed, rows: file.possibleTotals.rows.map(summary) }, notes, totalRows: file.totalRows, accepted: file.sales.length,
    refunds: file.sales.filter(sale => sale.refund).length,
    rejected: { count: file.rejected.length, rows: file.rejected.slice(0, LISTED) },
    dates: starts.length ? { from: starts[0], to: ends[ends.length - 1] } : null,
    totals: totals(file.sales), duplicates: plan.duplicates,
    suspected: { count: plan.suspected.length, included: input.includeSuspected, rows: plan.suspected.slice(0, LISTED).map(summary) },
    toImport, sample: plan.adding.slice(0, 10).map(summary),
    confirm: ready ? hash(
      bakeryId, plan.importKey, file.mapping, file.dateOrder.selected, file.period, input.includeSuspected,
      file.rowGroups.counted, file.rejected.length, plan.duplicates, plan.suspected.length, toImport,
    ) : '',
  }
  return { preview, rows: plan.rows }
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
    includeSuspected: input.includeSuspected === true,
    confirm: typeof input.confirm === 'string' ? input.confirm : '',
  }
}
