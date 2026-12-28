import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { roundQuantity, sumQuantity } from '@/lib/workspace/sales'

export const MAX_SALES_FILE_BYTES = 3_000_000
// JSON escaping makes the request a little larger than the file. The file itself is checked again after reading.
export const MAX_SALES_REQUEST_BYTES = 4_500_000
export const MAX_SALES_ROWS = 10_000
const MAX_COLUMNS = 100
const MAX_ITEM_NAME = 160
const MAX_AMOUNT = 1_000_000

export const SALES_FIELDS = ['item', 'quantity', 'revenue', 'date', 'transaction', 'line', 'eventType', 'rowType', 'modifier', 'location'] as const
export type SalesField = (typeof SALES_FIELDS)[number]
export type SalesMapping = Record<SalesField, number | null>

export const DATE_ORDERS = ['mdy', 'dmy', 'ymd'] as const
export type DateOrder = (typeof DATE_ORDERS)[number]

export interface SalesPeriod {
  start: string
  end: string
}

export interface SalesFileOptions {
  mapping?: SalesMapping
  dateOrder?: DateOrder
  period?: SalesPeriod
  // Labels of the row groups to count, and row numbers the user marked as totals.
  countRows?: string[]
  skipRows?: number[]
}

export const EXCEL_MESSAGE = 'This is an Excel file, which can’t be imported. In Toast, download the report again and choose CSV. Or open it in Excel, choose Save As, and pick CSV.'

// Kinds of row in one file, such as items and modifiers. Counting both can count the same money twice.
export interface RowGroup {
  label: string
  rows: number
  quantity: number
  revenueCents: number
}

export interface SalesColumn {
  index: number
  name: string
  personal: boolean
}

export interface RejectedSale {
  row: number
  reason: string
}

export interface ParsedSale {
  row: number
  itemName: string
  quantity: number
  revenueCents: number
  soldOn: string
  periodStart?: string
  refund: boolean
  // Raw transaction and line identifiers. Hash before storing; never send to a client.
  source: string
  origin?: 'square'
  // The file's own name for the location. Matched to one of the bakery's locations, never saved.
  location?: string
  locationId?: string
}

export interface SalesFile {
  columns: SalesColumn[]
  mapping: SalesMapping
  missing: Array<'item' | 'quantity' | 'revenue' | 'date'>
  dateOrder: { needed: boolean; selected: DateOrder | null; options: DateOrder[] }
  period: SalesPeriod | null
  rowGroups: { needed: boolean; groups: RowGroup[]; counted: string[] }
  possibleTotals: { needed: boolean; rows: ParsedSale[] }
  totalRows: number
  sales: ParsedSale[]
  rejected: RejectedSale[]
  notes: string[]
}

// In priority order. Square's headers are community-sourced and Toast's are
// unverified, so every choice can be changed by hand.
const HEADERS: Record<SalesField, readonly string[]> = {
  item: ['item', 'item name', 'menu item', 'menu item name', 'product', 'product name'],
  quantity: ['quantity', 'qty', 'item qty', 'item quantity', 'qty sold', 'quantity sold', 'items sold', 'units sold'],
  revenue: ['net sales', 'net amount', 'net revenue', 'revenue', 'sales', 'total sales', 'amount', 'total', 'gross sales', 'gross amount'],
  date: ['date', 'business date', 'sale date', 'sold on', 'order date', 'transaction date'],
  transaction: ['transaction id', 'order id', 'check id', 'receipt id', 'receipt number', 'order number'],
  line: ['line id', 'line item id', 'order item id', 'item selection id'],
  eventType: ['event type'],
  rowType: ['row type', 'item type', 'level'],
  modifier: ['modifier', 'modifier name'],
  location: ['location', 'location name', 'store', 'store name', 'restaurant', 'restaurant name'],
}

const MAX_ROW_GROUPS = 20
const MODIFIER_ROWS = 'Modifiers and add-ons'
const PLAIN_ROWS = 'Rows without a type'

const PERSONAL = /\b(?:customer|client|guest|buyer|recipient|cardholder|card|pan|payment id|email|e mail|phone|mobile|address|birthday|staff|employee|server|cashier|team member)\b/

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

function headerKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()
}

export function parseCsv(text: string): string[][] {
  const records: string[][] = []
  let record: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => { record.push(cell); cell = '' }
  const endRecord = () => { endCell(); records.push(record); record = [] }
  for (let index = text.charCodeAt(0) === 0xfeff ? 1 : 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[index + 1] === '"') { cell += '"'; index++ }
      else quoted = false
    } else if (char === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (char === ',') endCell()
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      endRecord()
    } else cell += char
  }
  if (quoted) throw new WorkspaceValidationError(['A quoted value in this CSV never closes. Export the file again.'])
  if (cell || record.length) endRecord()
  return records
}

export function parseAmount(value: string): number | null {
  let text = value.replace(/[\s\u00a0]/g, '').replace(/[\u2212\u2013]/g, '-')
  let sign = 1
  const parenthesised = text.match(/^\((.+)\)$/)
  if (parenthesised) { sign = -1; text = parenthesised[1] }
  text = text.replace(/^(-?)(?:[A-Z]{0,3}[$€£¥]|USD|CAD|AUD|GBP|EUR)(-?)/i, '$1$2')
  if (/^-/.test(text)) { sign = -sign; text = text.slice(1) }
  else if (/-$/.test(text)) { sign = -sign; text = text.slice(0, -1) }
  if (parenthesised && sign > 0) return null
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d+)?$/.test(text) || !/\d/.test(text)) return null
  const amount = Number(text.replace(/,/g, ''))
  return Number.isFinite(amount) && amount <= MAX_AMOUNT ? (amount === 0 ? 0 : sign * amount) : null
}

type DateCell = { iso: string; utc: boolean } | { parts: [number, number, number]; shortYear: boolean }

function iso(year: number, month: number, day: number): string | null {
  const value = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return year >= 2000 && isCalendarDate(value) ? value : null
}

function fullYear(value: string): number {
  return value.length === 2 ? 2000 + Number(value) : Number(value)
}

function readDate(value: string): DateCell | null {
  const time = value.match(/^(.+?)(?:,?\s+|T)\d{1,2}:\d{2}.*$/i)
  const text = (time?.[1] ?? value).trim()
  const found = (date: string | null) => date
    ? { iso: date, utc: !!time && /(?:\d|\s)(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.test(value) }
    : null
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/) ?? text.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (match) return found(iso(Number(match[1]), Number(match[2]), Number(match[3])))
  match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/)
  if (match) {
    return {
      parts: [Number(match[1]), Number(match[2]), Number(match[3])],
      shortYear: match[3].length === 2,
    }
  }
  const month = (name: string) => MONTHS.findIndex(entry => entry.startsWith(name.toLowerCase())) + 1
  match = text.match(/^(?:[a-z]{3,9},?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i)
  if (match) return found(iso(Number(match[3]), month(match[1]), Number(match[2])))
  match = text.match(/^(?:[a-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s-]([a-z]{3,9})\.?,?[\s-](\d{4}|\d{2})$/i)
  return match ? found(iso(fullYear(match[3]), month(match[2]), Number(match[1]))) : null
}

function ordered(cell: Extract<DateCell, { parts: unknown }>, order: DateOrder): string | null {
  const [first, second, third] = cell.parts
  switch (order) {
    case 'mdy': return iso(cell.shortYear ? 2000 + third : third, first, second)
    case 'dmy': return iso(cell.shortYear ? 2000 + third : third, second, first)
    case 'ymd': return cell.shortYear ? iso(2000 + first, second, third) : null
    default: {
      const exhaustive: never = order
      return exhaustive
    }
  }
}

// One export uses one format, so any row that fits only one order settles the
// file. If the whole file fits more than one order, the user must choose.
function findDateOrder(cells: Array<DateCell | null>, chosen?: DateOrder): SalesFile['dateOrder'] {
  const numeric = cells.flatMap(cell => cell && 'parts' in cell && DATE_ORDERS.some(order => ordered(cell, order)) ? [cell] : [])
  if (!numeric.length) return { needed: false, selected: null, options: [] }
  const fits = DATE_ORDERS.filter(order => numeric.every(cell => ordered(cell, order)))
  const options = fits.length ? fits : DATE_ORDERS.filter(order => numeric.some(cell => ordered(cell, order)))
  if (chosen && options.includes(chosen)) return { needed: false, selected: chosen, options }
  const same = fits.length > 0 && numeric.every(cell => new Set(fits.map(order => ordered(cell, order))).size === 1)
  return same ? { needed: false, selected: fits[0], options: [] } : { needed: true, selected: null, options }
}

function detectMapping(columns: SalesColumn[]): SalesMapping {
  const used = new Set<number>()
  return Object.fromEntries(SALES_FIELDS.map(field => {
    for (const name of HEADERS[field]) {
      const column = columns.find(entry => !entry.personal && !used.has(entry.index) && headerKey(entry.name) === name)
      if (column) {
        used.add(column.index)
        return [field, column.index]
      }
    }
    return [field, null]
  })) as SalesMapping
}

function readColumns(record: string[]): SalesColumn[] {
  return record.map((cell, index) => {
    const name = clean(cell).slice(0, 80) || `Column ${index + 1}`
    return { index, name, personal: PERSONAL.test(headerKey(name)) }
  })
}

function assertMapping(mapping: SalesMapping, columns: SalesColumn[]) {
  const chosen = SALES_FIELDS.flatMap(field => mapping[field] === null ? [] : [mapping[field] as number])
  if (chosen.some(index => !columns[index])) throw new WorkspaceValidationError(['Choose columns from this file.'])
  if (new Set(chosen).size !== chosen.length) throw new WorkspaceValidationError(['Use each column for only one thing.'])
  if (chosen.some(index => columns[index].personal)) {
    throw new WorkspaceValidationError(['Customer, staff and payment columns can’t be imported.'])
  }
}

function cents(amount: number): number {
  return Math.round(Number((amount * 100).toFixed(4))) || 0
}

function groupRows(labels: string[], amounts: Array<{ quantity: number; revenue: number }>): RowGroup[] {
  const groups = new Map<string, RowGroup>()
  labels.forEach((label, index) => {
    const group = groups.get(label) ?? { label, rows: 0, quantity: 0, revenueCents: 0 }
    groups.set(label, {
      ...group, rows: group.rows + 1, quantity: roundQuantity(group.quantity + amounts[index].quantity),
      revenueCents: group.revenueCents + cents(amounts[index].revenue),
    })
  })
  return Array.from(groups.values())
}

// Rows that may be totals: named like one, or, in a file of period totals, equal to
// the rows under them. Read bottom up so a menu total can be made of group totals.
// These are only candidates. A real product can match, so the user decides.
function findPossibleTotals(sales: ParsedSale[], compareAmounts: boolean): ParsedSale[] {
  const search = (fewest: number) => {
    const found = new Set<number>()
    for (let index = sales.length - 1; index >= 0; index--) {
      const { itemName, quantity, revenueCents } = sales[index]
      if (/^totals?\b|\btotals?:?$/i.test(itemName)) found.add(index)
      else if (compareAmounts && quantity > 0 && revenueCents > 0) {
        let [below, belowCents, rows] = [0, 0, 0]
        for (let next = index + 1; next < Math.min(sales.length, index + 500); next++) {
          if (found.has(next)) continue
          below = roundQuantity(below + sales[next].quantity)
          belowCents += sales[next].revenueCents
          rows += 1
          if (rows >= fewest && below === quantity && belowCents === revenueCents) { found.add(index); break }
        }
      }
    }
    return found
  }
  // One row matching the next is common by chance, so it counts only beside a clearer total.
  const several = search(2)
  const found = several.size ? search(1) : several
  return sales.filter((_, index) => found.has(index))
}

function eventKind(value: string): 'sale' | 'refund' | null {
  if (/refund|return/i.test(value)) return 'refund'
  return !value || /^(?:payment|sale|purchase|exchange)$/i.test(value) ? 'sale' : null
}

export function readSalesFile(csv: string, options: SalesFileOptions = {}): SalesFile {
  // Zip-based .xlsx, or an older .xls read as text.
  if (/^PK\u0003|^\ufffd\ufffd\u0011\ufffd/.test(csv)) {
    throw new WorkspaceValidationError([EXCEL_MESSAGE])
  }
  if (new TextEncoder().encode(csv).byteLength > MAX_SALES_FILE_BYTES) {
    throw new WorkspaceValidationError(['This file is larger than 3 MB. Export a shorter date range.'])
  }
  const records = parseCsv(csv).map((cells, index) => ({ cells, row: index + 1 }))
    .filter(record => record.cells.some(cell => cell.trim()))
  if (records.length < 2) {
    throw new WorkspaceValidationError(['CSV sales import needs a header row and at least one data row.'])
  }
  // Some exports print a report title above the header.
  const titled = records.slice(0, 15).findIndex(({ cells }) => {
    const found = detectMapping(readColumns(cells))
    return found.item !== null && (found.quantity !== null || found.revenue !== null)
  })
  const [header, ...data] = records.slice(Math.max(0, titled))
  if (header.cells.length > MAX_COLUMNS) throw new WorkspaceValidationError(['This file has more than 100 columns.'])
  if (!data.length) throw new WorkspaceValidationError(['CSV sales import needs a header row and at least one data row.'])
  if (data.length > MAX_SALES_ROWS) {
    throw new WorkspaceValidationError(['CSV sales import is limited to 10,000 rows. Export a shorter date range.'])
  }

  const columns = readColumns(header.cells)
  const mapping = options.mapping ?? detectMapping(columns)
  assertMapping(mapping, columns)
  const period = mapping.date === null ? options.period ?? null : null
  const missing = (['item', 'quantity', 'revenue', 'date'] as const)
    .filter(field => mapping[field] === null && !(field === 'date' && period))
  const at = (cells: string[], field: SalesField) => mapping[field] === null ? '' : clean(cells[mapping[field] as number])
  const dates = data.map(({ cells }) => readDate(at(cells, 'date')))
  const dateOrder = findDateOrder(dates, options.dateOrder)
  const file: SalesFile = {
    columns, mapping, missing, dateOrder, period, totalRows: data.length, sales: [], rejected: [], notes: [],
    rowGroups: { needed: false, groups: [], counted: [] }, possibleTotals: { needed: false, rows: [] },
  }
  const labels = data.map(({ cells }) => at(cells, 'modifier') ? MODIFIER_ROWS : at(cells, 'rowType').slice(0, 80) || PLAIN_ROWS)
  if (new Set(labels).size > MAX_ROW_GROUPS) {
    throw new WorkspaceValidationError(['The row type column has too many different values. Choose a column that only says what kind of row it is.'])
  }
  const groups = groupRows(labels, data.map(({ cells }) => ({ quantity: parseAmount(at(cells, 'quantity')) ?? 0, revenue: parseAmount(at(cells, 'revenue')) ?? 0 })))
  if (groups.length > 1) {
    const counted = (options.countRows ?? []).filter(label => groups.some(group => group.label === label))
    file.rowGroups = { needed: !counted.length, groups, counted }
  }
  if (missing.length || dateOrder.needed || file.rowGroups.needed) return file

  if (mapping.revenue !== null) {
    const { name } = columns[mapping.revenue]
    file.notes.push(/\bgross\b/.test(headerKey(name))
      ? `Sales amounts come from “${name}”, which usually leaves discounts in. Choose a net sales column if this file has one.`
      : `Sales amounts come from “${name}”.`)
  }
  if (dates.some(cell => cell && 'utc' in cell && cell.utc)) {
    file.notes.push('Some dates include a time zone. We kept the calendar date as written, so late sales may fall on the next day.')
  }

  data.forEach(({ cells, row }, index) => {
    const reject = (reason: string) => { file.rejected.push({ row, reason }) }
    if (groups.length > 1 && !file.rowGroups.counted.includes(labels[index])) return reject(`You chose not to count “${labels[index]}”.`)
    const itemName = at(cells, 'item')
    if (!itemName) return reject('No item name.')
    if (itemName.length > MAX_ITEM_NAME) return reject(`The item name is longer than ${MAX_ITEM_NAME} characters.`)
    if (/^(?:grand |sub ?)?totals?:?$/i.test(itemName)) return reject('This looks like a total row, not an item.')
    const event = at(cells, 'eventType')
    const kind = eventKind(event)
    if (!kind) return reject(`Event type “${event.slice(0, 40)}” isn’t a sale or refund.`)
    let quantity = parseAmount(at(cells, 'quantity'))
    if (quantity === null) return reject('The quantity isn’t a number we can read.')
    let revenue = parseAmount(at(cells, 'revenue'))
    if (revenue === null) return reject('The sales amount isn’t a number we can read.')
    if (kind === 'refund') {
      quantity = quantity && -Math.abs(quantity)
      revenue = revenue && -Math.abs(revenue)
    }
    let soldOn: string | null = period?.end ?? null
    const date = dates[index]
    if (!period && date) {
      soldOn = 'iso' in date ? date.iso : dateOrder.selected && ordered(date, dateOrder.selected)
    }
    if (!soldOn) return reject('The date is missing or isn’t a real date.')
    const ids = [at(cells, 'transaction'), at(cells, 'line')]
    file.sales.push({
      row, itemName, soldOn,
      quantity: roundQuantity(quantity),
      revenueCents: cents(revenue),
      ...(period && period.start !== period.end && { periodStart: period.start }),
      refund: quantity < 0 || revenue < 0,
      source: ids.some(Boolean) ? JSON.stringify(ids) : '',
      ...(mapping.location !== null && { location: at(cells, 'location').slice(0, MAX_ITEM_NAME) }),
    })
  })
  const rows = findPossibleTotals(file.sales, !!period)
  file.possibleTotals = { needed: rows.length > 0 && !options.skipRows, rows }
  const skipped = rows.filter(sale => options.skipRows?.includes(sale.row))
  if (skipped.length) {
    file.sales = file.sales.filter(sale => !skipped.includes(sale))
    file.rejected.push(...skipped.map(({ row, itemName }) => ({ row, reason: `You marked “${itemName}” as a total.` })))
    file.rejected.sort((a, b) => a.row - b.row)
    file.notes.push(`Left out ${skipped.length} total ${skipped.length === 1 ? 'row' : 'rows'}: ${sumQuantity(skipped)} items.`)
  }
  return file
}

// The original all-or-nothing reader for simple item, quantity, revenue, date files.
export function parseSalesCsv(value: unknown): ParsedSale[] {
  const csv = typeof value === 'string' ? value
    : value && typeof value === 'object' && 'csv' in value && typeof value.csv === 'string' ? value.csv : ''
  const file = readSalesFile(csv)
  if (file.missing.length) {
    throw new WorkspaceValidationError(['CSV header must include item, quantity, revenue, and date.'])
  }
  if (file.dateOrder.needed) {
    throw new WorkspaceValidationError(['These dates could be month-first or day-first. Choose the date order.'])
  }
  if (file.rowGroups.needed) {
    throw new WorkspaceValidationError(['This file mixes kinds of row, such as items and modifiers. Import it on the workspace page and choose which to count.'])
  }
  if (file.rejected.length) {
    throw new WorkspaceValidationError(file.rejected.map(({ row, reason }) => `Row ${row}: ${reason}`))
  }
  return file.sales
}
