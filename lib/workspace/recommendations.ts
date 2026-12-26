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
  return `Post by ${postDate} ${clock} ${bakery.timezone} for ${pickupDate} pickup, using a ${leadDays}-day notice window.`
}

export function buildLocalRecommendations(
  bakery: Bakery,
  catalog: CatalogItem[],
  sales: SalesRow[],
  now: Date = new Date()
): LocalRecommendations {
  const today = calendarDateInTimeZone(now, bakery.timezone)
  const weekStart = addDays(today, -6)
  const recentSales = sales.filter((row) => row.soldOn >= weekStart && row.soldOn <= today)
  const lastSevenDaysQuantity = recentSales.reduce((total, row) => total + row.quantity, 0)
  const lastSevenDaysRevenueCents = recentSales.reduce((total, row) => total + row.revenueCents, 0)
  const unavailable: string[] = []

  if (sales.length === 0) {
    unavailable.push('No imported sales rows are available for this bakery yet.')
  }
  if (catalog.length === 0) {
    unavailable.push('Add catalog items before local recommendations can include posting windows and margins.')
  } else if (catalog.every((item) => item.costCents == null)) {
    unavailable.push('Local margins stay unavailable until catalog items have a recorded cost.')
  }

  const salesByName = new Map<string, SalesRow[]>()
  for (const row of sales) {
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
    ? `Weekly goals are ${bakery.goals.weeklyOrders} orders and $${(bakery.goals.weeklyRevenueCents / 100).toFixed(2)}. Import sales to compare recent local demand.`
    : `Last 7 days in ${bakery.timezone}: ${lastSevenDaysQuantity} items / $${(lastSevenDaysRevenueCents / 100).toFixed(2)} versus goals of ${bakery.goals.weeklyOrders} orders and $${(bakery.goals.weeklyRevenueCents / 100).toFixed(2)}.`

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
  const salesQuantity = rows.reduce((total, row) => total + row.quantity, 0)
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
      ? `Estimated unit margin is $${((unitMarginCents ?? 0) / 100).toFixed(2)} from the recorded catalog price and cost.`
      : 'Margin unavailable because item cost is not recorded.',
    leadTimeHours: item?.leadTimeHours ?? bakery.defaultLeadTimeHours,
    postingWindow: postingWindowFor(bakery, today, item?.leadTimeHours ?? bakery.defaultLeadTimeHours),
    sampleNote: rows.length === 0
      ? 'No imported sales match this item name.'
      : `${rows.length} imported sales row${rows.length === 1 ? '' : 's'} matched this item name.`,
  }
}
