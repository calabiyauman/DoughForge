import { formatCents, isCustomAmount, salePartlyWithin, saleWithin, sumQuantity } from '@/lib/workspace/sales'
import type {
  Bakery,
  CatalogItem,
  LocalItemRecommendation,
  LocalRecommendations,
  SalesRow,
  Weekday,
} from '@/lib/workspace/types'

const WEEKDAY_FROM_UTC: Weekday[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function calendarDateInTimeZone(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function weekdayFromIso(isoDate: string): Weekday {
  return WEEKDAY_FROM_UTC[new Date(`${isoDate}T12:00:00Z`).getUTCDay()]
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase()
}

function upcomingOpenDates(bakery: Bakery, today: string, count: number): string[] {
  const openDays = new Set(bakery.hours.filter((entry) => !entry.closed).map((entry) => entry.day))
  const dates: string[] = []
  for (let offset = 0; offset < 21 && dates.length < count; offset += 1) {
    const candidate = addDays(today, offset)
    if (openDays.has(weekdayFromIso(candidate))) {
      dates.push(candidate)
    }
  }
  return dates
}

function postingWindowFor(bakery: Bakery, today: string, leadTimeHours: number | null): string {
  const leadDays = Math.max(1, Math.ceil((leadTimeHours ?? bakery.defaultLeadTimeHours) / 24))
  const openDates = upcomingOpenDates(bakery, today, 3)
  if (openDates.length === 0) {
    return `No open days are listed. Review hours before posting in ${bakery.timezone}.`
  }
  const pickupDate = openDates.find((date) => addDays(date, -leadDays) >= today) ?? openDates[openDates.length - 1]
  const postDate = addDays(pickupDate, -leadDays)
  const hours = bakery.hours.find((entry) => entry.day === weekdayFromIso(postDate))
  const clock = hours && !hours.closed && hours.open ? hours.open : '16:00'
  return `Post by ${postDate} ${clock} ${bakery.timezone} for ${pickupDate} pickup. That gives customers ${leadDays} ${leadDays === 1 ? 'day' : 'days'} to order.`
}

export function buildLocalRecommendations(
  bakery: Bakery,
  catalog: CatalogItem[],
  sales: SalesRow[],
  now: Date = new Date()
): LocalRecommendations {
  const today = calendarDateInTimeZone(now, bakery.timezone)
  const weekStart = addDays(today, -6)
  const recentSales = sales.filter((row) => saleWithin(row, weekStart, today))
  const lastSevenDaysQuantity = sumQuantity(recentSales)
  const lastSevenDaysRevenueCents = recentSales.reduce((total, row) => total + row.revenueCents, 0)
  const unavailable: string[] = []

  if (sales.length === 0) {
    unavailable.push('No imported sales yet.')
  }
  if (sales.some((row) => salePartlyWithin(row, weekStart, today))) {
    unavailable.push('Some imported totals cover more than the last 7 days, so they are not in the 7-day figures.')
  }
  if (catalog.length === 0) {
    unavailable.push('Add your products to see the profit on each one and when to post about it.')
  } else if (catalog.every((item) => item.costCents == null)) {
    unavailable.push('Add what each product costs to make to see your profit on it.')
  }

  const salesByName = new Map<string, SalesRow[]>()
  for (const row of sales) {
    // Counted in the totals above, but there is no product to recommend.
    if (isCustomAmount(row)) continue
    const key = normalizeName(row.itemName)
    const current = salesByName.get(key) ?? []
    current.push(row)
    salesByName.set(key, current)
  }

  const seen = new Set<string>()
  const items: LocalItemRecommendation[] = catalog.map((item) => {
    const key = normalizeName(item.name)
    seen.add(key)
    return recommendationFor(item.name, item, salesByName.get(key) ?? [], bakery, today)
  })

  for (const [key, rows] of salesByName) {
    if (seen.has(key)) continue
    items.push(recommendationFor(rows[0]?.itemName ?? key, null, rows, bakery, today))
  }

  const goalNote = sales.length === 0
    ? `Weekly goals are ${bakery.goals.weeklyOrders} orders and $${(bakery.goals.weeklyRevenueCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}. Import your sales to see how you’re doing.`
    : `Last 7 days in ${bakery.timezone}: ${lastSevenDaysQuantity} items / ${formatCents(lastSevenDaysRevenueCents)} versus goals of ${bakery.goals.weeklyOrders} orders and $${(bakery.goals.weeklyRevenueCents / 100).toFixed(2)}.`

  return {
    generatedForDate: today,
    timezone: bakery.timezone,
    lastSevenDaysQuantity,
    lastSevenDaysRevenueCents,
    weeklyOrderGoal: bakery.goals.weeklyOrders,
    weeklyRevenueGoalCents: bakery.goals.weeklyRevenueCents,
    goalNote,
    items,
    unavailable,
  }
}

function recommendationFor(
  name: string,
  item: CatalogItem | null,
  rows: SalesRow[],
  bakery: Bakery,
  today: string
): LocalItemRecommendation {
  const salesQuantity = sumQuantity(rows)
  const salesRevenueCents = rows.reduce((total, row) => total + row.revenueCents, 0)
  const averageSalePriceCents = salesQuantity > 0 ? Math.round(salesRevenueCents / salesQuantity) : null
  const costCents = item?.costCents ?? null
  const catalogPriceCents = item?.priceCents ?? null
  const priceForMargin = catalogPriceCents ?? averageSalePriceCents
  const marginAvailable = costCents != null && priceForMargin != null
  const unitMarginCents = marginAvailable ? priceForMargin - costCents : null

  return {
    catalogItemId: item?.id ?? null,
    name,
    salesQuantity,
    salesRevenueCents,
    salesRows: rows.length,
    averageSalePriceCents,
    catalogPriceCents,
    costCents,
    unitMarginCents,
    marginStatus: marginAvailable ? 'ok' : 'unavailable',
    marginNote: marginAvailable
      ? `About $${((unitMarginCents ?? 0) / 100).toFixed(2)} profit each, from your price and cost.`
      : 'add what it costs to make to see your profit',
    leadTimeHours: item?.leadTimeHours ?? bakery.defaultLeadTimeHours,
    postingWindow: postingWindowFor(bakery, today, item?.leadTimeHours ?? bakery.defaultLeadTimeHours),
    sampleNote: rows.length === 0
      ? 'No imported sales have this name yet.'
      : '',
  }
}
