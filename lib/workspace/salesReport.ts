import { addCalendarDays } from '@/lib/trends/dates'
import { formatCents, isCustomAmount, roundQuantity, salePartlyWithin, saleWithin, sumQuantity } from '@/lib/workspace/sales'
import { salePlace, salesPlaces, type SalesPlace } from '@/lib/workspace/salesLocations'
import {
  SALES_PERIODS,
  type Bakery, type CatalogItem, type Location, type SalesLine, type SalesPeriodChoice, type SalesRow, type SalesSummary, type ShopRequest,
} from '@/lib/workspace/types'

// Every total of imported sales comes from here: reports, sales ideas, the assistant and the demo.

export interface SalesDates {
  startDate: string
  endDate: string
}

export function salesPeriodLabel(period: SalesPeriodChoice): string {
  switch (period) {
    case '7-days': return 'Last 7 days'
    case '30-days': return 'Last 30 days'
    case 'all': return 'All recorded sales'
    default: {
      const exhaustive: never = period
      return exhaustive
    }
  }
}

// Both ends count, and today is the last day. Null means every date.
export function salesDates(period: SalesPeriodChoice, today: string): SalesDates | null {
  switch (period) {
    case '7-days': return { startDate: addCalendarDays(today, -6), endDate: today }
    case '30-days': return { startDate: addCalendarDays(today, -29), endDate: today }
    case 'all': return null
    default: {
      const exhaustive: never = period
      return exhaustive
    }
  }
}

function shortDay(day: string, year: boolean): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year && { year: 'numeric' }) })
}

// "Dec 21 to Dec 27, 2026"
export function dateSpan(from: string, to: string): string {
  return from === to ? shortDay(to, true) : `${shortDay(from, from.slice(0, 4) !== to.slice(0, 4))} to ${shortDay(to, true)}`
}

const nameKey = (name: string) => name.trim().toLowerCase()
const firstDay = (row: SalesRow) => row.periodStart ?? row.soldOn

function span(rows: SalesRow[]): { from: string; to: string } | null {
  if (!rows.length) return null
  return rows.reduce(({ from, to }, row) => ({
    from: firstDay(row) < from ? firstDay(row) : from, to: row.soldOn > to ? row.soldOn : to,
  }), { from: firstDay(rows[0]), to: rows[0].soldOn })
}

const revenue = (rows: SalesRow[]) => rows.reduce((total, row) => total + row.revenueCents, 0)

// The lines always add up to the totals. Anything not counted is in leftOut.
export function summarizeSales(sales: SalesRow[], catalog: CatalogItem[], dates: SalesDates | null): SalesSummary {
  const counted = dates ? sales.filter((row) => saleWithin(row, dates.startDate, dates.endDate)) : sales
  const longer = dates ? sales.filter((row) => salePartlyWithin(row, dates.startDate, dates.endDate)) : []

  // A sales file can't tell two products with the same name apart, so the first one gets the sales.
  const products = new Map<string, CatalogItem>()
  for (const item of catalog) if (!products.has(nameKey(item.name))) products.set(nameKey(item.name), item)

  const lines = new Map<string, SalesLine>()
  for (const row of counted) {
    const custom = isCustomAmount(row)
    const product = custom ? undefined : products.get(nameKey(row.itemName))
    const key = `${custom ? 'custom' : 'item'}:${nameKey(row.itemName)}`
    const line = lines.get(key) ?? {
      kind: custom ? 'custom' : product ? 'product' : 'other', catalogItemId: product?.id ?? null, name: product?.name ?? row.itemName.trim(),
      quantity: 0, revenueCents: 0, rows: 0, averagePriceCents: null, priceCents: product?.priceCents ?? null, costCents: product?.costCents ?? null,
    }
    lines.set(key, { ...line, quantity: roundQuantity(line.quantity + row.quantity), revenueCents: line.revenueCents + row.revenueCents, rows: line.rows + 1 })
  }

  const covered = span(counted)
  const outside = span(longer)
  return {
    startDate: dates?.startDate ?? covered?.from ?? '',
    endDate: dates?.endDate ?? covered?.to ?? '',
    quantity: sumQuantity(counted),
    revenueCents: revenue(counted),
    rows: counted.length,
    lines: Array.from(lines.values())
      .map((line) => ({ ...line, averagePriceCents: line.quantity > 0 && line.revenueCents > 0 ? Math.round(line.revenueCents / line.quantity) : null }))
      .sort((a, b) => Number(a.kind === 'custom') - Number(b.kind === 'custom') || b.revenueCents - a.revenueCents || a.name.localeCompare(b.name)),
    leftOut: outside && { rows: longer.length, quantity: sumQuantity(longer), revenueCents: revenue(longer), ...outside },
  }
}

export function leftOutNote({ leftOut }: SalesSummary): string {
  if (!leftOut) return ''
  const { rows, quantity, revenueCents, from, to } = leftOut
  return `Not counted here: ${rows === 1 ? 'an imported total that covers' : `${rows.toLocaleString('en-US')} imported totals that cover`} more days than this (${dateSpan(from, to)}), for ${quantity.toLocaleString('en-US')} items and ${formatCents(revenueCents)}. We can’t tell which of those sales fall in these dates.`
}

// Compares sales with the sales goal and orders with the order goal. Items are never compared with orders.
export function goalNotes({ goals }: Pick<Bakery, 'goals'>, week: SalesSummary, requests: ShopRequest[]): string[] {
  const notes: string[] = []
  if (goals.weeklyRevenueCents > 0) {
    notes.push(`${formatCents(week.revenueCents)} in imported sales, toward your goal of ${formatCents(goals.weeklyRevenueCents)} a week.`)
  }
  if (goals.weeklyOrders > 0) {
    const done = requests.filter(({ status, preferredDate }) => status === 'completed' && preferredDate >= week.startDate && preferredDate <= week.endDate)
    const total = done.reduce((sum, { estimatedSubtotalCents }) => sum + estimatedSubtotalCents, 0)
    const goal = `${goals.weeklyOrders.toLocaleString('en-US')} ${goals.weeklyOrders === 1 ? 'order' : 'orders'} a week`
    notes.push(done.length
      ? `${done.length.toLocaleString('en-US')} DoughForge ${done.length === 1 ? 'order' : 'orders'} completed, toward your goal of ${goal}. ${done.length === 1 ? 'It comes' : 'They come'} to ${formatCents(total)}, which isn’t in the imported sales. Register orders can’t be counted, because sales files don’t say how many there were.`
      : `Your goal of ${goal} isn’t compared here. No DoughForge orders were completed in these dates, and sales files don’t say how many orders there were.`)
  }
  return notes
}

export interface SalesReport {
  period: SalesPeriodChoice
  // Empty for every location.
  place: string
  places: SalesPlace[]
  summary: SalesSummary
  // The same dates for each place, whichever one is chosen above. They add up to all.
  comparison: { all: SalesSummary; places: Array<SalesPlace & { summary: SalesSummary }> } | null
  // Only for a week of the whole bakery, because the goals are weekly and for the whole bakery.
  goals: string[]
  unsold: string[]
  // The last day with a sale, when this period has none.
  lastSale: string
}

export function buildSalesReport(
  { bakery, catalog, sales, locations, requests, today }: {
    bakery: Pick<Bakery, 'goals'>; catalog: CatalogItem[]; sales: SalesRow[]; locations: Location[]; requests: ShopRequest[]; today: string
  },
  choice: { period?: string | null; location?: string | null } = {},
): SalesReport {
  const period = SALES_PERIODS.find((entry) => entry === choice.period) ?? '7-days'
  const places = salesPlaces(sales, locations)
  const place = places.find(({ id }) => id === choice.location)?.id ?? ''
  const dates = salesDates(period, today)
  const at = (id: string) => sales.filter((row) => salePlace(row, locations) === id)
  const chosen = place ? at(place) : sales
  const summary = summarizeSales(chosen, catalog, dates)
  const sold = new Set(summary.lines.map(({ catalogItemId }) => catalogItemId))
  return {
    period, place, places, summary,
    comparison: places.length ? {
      all: summarizeSales(sales, catalog, dates), places: places.map((entry) => ({ ...entry, summary: summarizeSales(at(entry.id), catalog, dates) })),
    } : null,
    goals: period === '7-days' && !place && sales.length ? goalNotes(bakery, summary, requests) : [],
    unsold: summary.rows ? catalog.filter(({ id }) => !sold.has(id)).map(({ name }) => name) : [],
    lastSale: summary.rows ? '' : span(chosen)?.to ?? '',
  }
}