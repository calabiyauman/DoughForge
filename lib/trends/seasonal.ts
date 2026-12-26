import { daysBetween, localIsoDate } from './dates'
import { TREND_TOPICS } from './topics'
import type { OccasionEvent, SeasonalSignal, TrendTopic } from './types'

export const BAKERY_TIMEZONE = 'America/New_York'

type OccasionDef = {
  id: string
  name: string
  leadDays: number
  note: string
  dateForYear: (year: number) => string
}

function nthWeekday(year: number, monthIndex: number, weekday: number, nth: number): string {
  const first = new Date(Date.UTC(year, monthIndex, 1))
  const offset = (weekday - first.getUTCDay() + 7) % 7
  const day = 1 + offset + (nth - 1) * 7
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10)
}

export function easterSunday(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)
}

const OCCASIONS: OccasionDef[] = [
  {
    id: 'new-year',
    name: "New Year's Day",
    leadDays: 10,
    note: 'Brunch pastries and celebration cakes are common bakery requests around New Year.',
    dateForYear: (year) => `${year}-01-01`,
  },
  {
    id: 'valentines',
    name: "Valentine's Day",
    leadDays: 21,
    note: 'Heart cookies, cupcakes, chocolate desserts, and boxed treats are typical Valentine bakery demand.',
    dateForYear: (year) => `${year}-02-14`,
  },
  {
    id: 'easter',
    name: 'Easter',
    leadDays: 21,
    note: 'Spring celebration cakes, including carrot cake, often rise in the weeks before Easter.',
    dateForYear: easterSunday,
  },
  {
    id: 'mothers-day',
    name: "Mother's Day",
    leadDays: 18,
    note: 'Brunch pastries, cupcakes, and decorated cakes are common Mother’s Day bakery orders.',
    dateForYear: (year) => nthWeekday(year, 4, 0, 2),
  },
  {
    id: 'fathers-day',
    name: "Father's Day",
    leadDays: 14,
    note: 'Celebration cakes and cookie gifts are common Father’s Day bakery requests.',
    dateForYear: (year) => nthWeekday(year, 5, 0, 3),
  },
  {
    id: 'halloween',
    name: 'Halloween',
    leadDays: 18,
    note: 'Decorated cookies, cupcakes, and brownies are common Halloween bakery items.',
    dateForYear: (year) => `${year}-10-31`,
  },
  {
    id: 'thanksgiving',
    name: 'Thanksgiving',
    leadDays: 21,
    note: 'Holiday desserts and gathering cakes often start moving in the weeks before Thanksgiving.',
    dateForYear: (year) => nthWeekday(year, 10, 4, 4),
  },
  {
    id: 'christmas',
    name: 'Christmas and holiday baking',
    leadDays: 35,
    note: 'Cookie trays, gingerbread, cinnamon rolls, and holiday desserts are typical December bakery demand.',
    dateForYear: (year) => `${year}-12-25`,
  },
]

const ACTIVE_OCCASIONS = OCCASIONS

function topicsForOccasion(occasionId: string): string[] {
  return TREND_TOPICS.filter((topic) => topic.occasionIds.includes(occasionId)).map((topic) => topic.name)
}

export function occasionsAround(now: Date, horizonDays = 45): OccasionEvent[] {
  const today = localIsoDate(now, BAKERY_TIMEZONE)
  const year = Number(today.slice(0, 4))
  const events: OccasionEvent[] = []
  for (const occasion of ACTIVE_OCCASIONS) {
    for (const candidateYear of [year - 1, year, year + 1]) {
      const date = occasion.dateForYear(candidateYear)
      if (!date) continue
      const daysUntil = daysBetween(today, date)
      const windowStart = -2
      if (daysUntil >= windowStart - occasion.leadDays && daysUntil <= horizonDays) {
        events.push({
          id: occasion.id,
          name: occasion.name,
          date,
          daysUntil,
          leadDays: occasion.leadDays,
          topics: topicsForOccasion(occasion.id),
          note: occasion.note,
        })
      }
    }
  }
  const unique = new Map<string, OccasionEvent>()
  for (const event of events) unique.set(event.id + event.date, event)
  return [...unique.values()].sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name))
}

export function seasonalSignalForTopic(topic: TrendTopic, now: Date): SeasonalSignal {
  const nearby = occasionsAround(now, 60).filter((event) => topic.occasionIds.includes(event.id) && event.daysUntil <= event.leadDays && event.daysUntil >= -2)
  return {
    status: 'ok',
    source: 'DoughForge bakery occasion calendar (US dates, America/New_York)',
    inSeason: nearby.length > 0,
    occasions: nearby.map((event) => ({
      id: event.id,
      name: event.name,
      date: event.date,
      daysUntil: event.daysUntil,
    })),
    reason: nearby.length ? null : 'No listed bakery occasion window is open for this topic today.',
  }
}

export function occasionArticle(occasionId: string): string | null {
  switch (occasionId) {
    case 'new-year':
      return 'New_Year'
    case 'valentines':
      return "Valentine's_Day"
    case 'easter':
      return 'Easter'
    case 'mothers-day':
      return "Mother's_Day"
    case 'fathers-day':
      return "Father's_Day"
    case 'halloween':
      return 'Halloween'
    case 'thanksgiving':
      return 'Thanksgiving'
    case 'christmas':
      return 'Christmas'
    default:
      return null
  }
}

export function calendarNote(): string {
  return 'Occasion dates are a planning calendar, not measured customer searches. Regional event listings were not added because no approved no-auth events feed is in use.'
}
