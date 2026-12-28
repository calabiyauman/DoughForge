import { formatCents } from '@/lib/workspace/sales'
import { goalNotes, leftOutNote, salesDates, summarizeSales } from '@/lib/workspace/salesReport'
import type {
  Bakery,
  CatalogItem,
  LocalRecommendations,
  SalesRow,
  ShopRequest,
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
  now: Date = new Date(),
  requests: ShopRequest[] = []
): LocalRecommendations {
  const today = calendarDateInTimeZone(now, bakery.timezone)
  const week = summarizeSales(sales, catalog, salesDates('7-days', today))
  const { weeklyOrders, weeklyRevenueCents } = bakery.goals

  const unavailable: string[] = []
  if (sales.length === 0) unavailable.push('No imported sales yet.')
  if (week.leftOut) unavailable.push(leftOutNote(week))
  if (catalog.length === 0) {
    unavailable.push('Add your products to see what’s left after product cost and when to post about each one.')
  } else if (catalog.every((item) => item.costCents == null)) {
    unavailable.push('Add what each product costs to make to see what’s left after product cost.')
  }

  // Every product is here, sold or not, because each one has a day to post.
  const soldAs = (id: string) => week.lines.find(({ catalogItemId }) => catalogItemId === id)
  const items = [
    ...catalog.map((item) => ({ item, name: item.name, line: soldAs(item.id) })),
    ...week.lines.filter(({ kind }) => kind === 'other').map((line) => ({ item: null, name: line.name, line })),
  ].map(({ item, name, line }) => {
    const leadTimeHours = item?.leadTimeHours ?? bakery.defaultLeadTimeHours
    return {
      catalogItemId: item?.id ?? null,
      name,
      salesQuantity: line?.quantity ?? 0,
      salesRevenueCents: line?.revenueCents ?? 0,
      leadTimeHours,
      postingWindow: postingWindowFor(bakery, today, leadTimeHours),
    }
  })

  return {
    generatedForDate: today,
    timezone: bakery.timezone,
    sales: week,
    weeklyOrderGoal: weeklyOrders,
    weeklyRevenueGoalCents: weeklyRevenueCents,
    goalNotes: sales.length
      ? goalNotes(bakery, week, requests)
      : [`Your weekly goals are ${weeklyOrders} orders and ${formatCents(weeklyRevenueCents)} in sales. Import your sales to see how you’re doing.`],
    items,
    unavailable,
  }
}
