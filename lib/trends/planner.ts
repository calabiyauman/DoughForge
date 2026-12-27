import { addCalendarDays, localIsoDate, utcDay } from './dates'
import { defaultFetchJson } from './http'
import { BAKERY_TIMEZONE, OCCASIONS } from './seasonal'
import { fetchWikipediaSeries } from './sources'
import { TREND_TOPICS } from './topics'
import type { JsonFetcher, SeriesStat } from './types'

// Extra pairings are editorial suggestions for the planner, not measured trends
// or changes to the twelve-topic Radar feed.
const extras: Record<string, string[]> = {
  'new-year': ['Croissant', 'Bagel'],
  easter: ['Hot_cross_bun', 'Easter_bread'],
  'fathers-day': ['Cheesecake', 'Chocolate_chip_cookie', 'Chocolate_brownie'],
  independence: ['Apple_pie', 'Shortcake', 'Cupcake'],
  thanksgiving: ['Pumpkin_pie', 'Apple_pie', 'Pecan_pie'],
}

export const holidays = [
  ...OCCASIONS,
  { id: 'independence', name: 'Independence Day', leadDays: 14, dateForYear: (year: number) => `${year}-07-04` },
]

export function planningCalendar(now: Date, timezone = BAKERY_TIMEZONE) {
  const today = localIsoDate(now, timezone)
  const year = Number(today.slice(0, 4))
  const end = `${year + 1}-12-31`
  const events = holidays.flatMap(({ id, name, leadDays, dateForYear }) =>
    [year, year + 1].map(y => {
      const date = dateForYear(y)
      return { id, name, date, planFrom: addCalendarDays(date, -leadDays) }
    }),
  ).filter(event => event.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  return { today, end, events, timezone }
}

export function comparisonWindows(holiday: typeof holidays[number], now: Date) {
  // Use completed occurrences even when the selected holiday is over a year away.
  const through = utcDay(now, 2)
  const year = Number(through.slice(0, 4))
  const latest = holiday.dateForYear(year) <= through ? year : year - 1
  return [through, ...[0, 1, 2].map(i => holiday.dateForYear(latest - i))].map(end => ({
    start: addCalendarDays(end, -13),
    week: addCalendarDays(end, -6),
    end,
  }))
}

export function holidayTopics(holiday: typeof holidays[number]) {
  const articles = [
    ...TREND_TOPICS.filter(topic => topic.occasionIds.includes(holiday.id)).map(topic => topic.article),
    ...(extras[holiday.id] ?? []),
  ]
  return articles.map(article => ({
    article,
    name: TREND_TOPICS.find(topic => topic.article === article)?.name ?? article.replace(/_/g, ' '),
  }))
}

export async function holidayReadings(holiday: typeof holidays[number], now: Date, fetchJson: JsonFetcher = defaultFetchJson) {
  const windows = comparisonWindows(holiday, now)
  const topics = holidayTopics(holiday)
  // At most five topics × four windows. Bound fan-out and the total wait on outages.
  const deadline = Date.now() + 8000
  const tasks = windows.flatMap(({ start, end }) => {
    const stamps = Array.from({ length: 14 }, (_, i) => addCalendarDays(start, i).replace(/-/g, ''))
    return topics.map(({ article }) => async () => {
      const remaining = deadline - Date.now()
      if (remaining <= 0) return null
      const signal = await fetchWikipediaSeries(
        url => fetchJson(url, Math.min(3000, remaining)),
        article, stamps, stamps[0], stamps[13], start, end,
      )
      return signal.status === 'ok' ? signal.recent : null
    })
  })
  const readings: (SeriesStat | null)[] = []
  for (let i = 0; i < tasks.length; i += 5) {
    readings.push(...await Promise.all(tasks.slice(i, i + 5).map(run => run())))
  }
  const rows = topics.map((topic, index) => ({
    ...topic,
    values: windows.map((_, i) => readings[i * topics.length + index]),
  }))
  return { id: holiday.id, windows, rows, complete: readings.every(Boolean) }
}
