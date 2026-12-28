import type { Db } from 'mongodb'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import type { AnalyticsEventName, AnalyticsSurface } from '@/lib/workspace/types'
import { QUERY_MS } from './database'

const DAY = 86_400_000
const MAX_GROUPS = 50_000
const FUNNEL_EVENTS: AnalyticsEventName[] = ['early_access_requested', 'signup', 'onboarding_complete']

// Whole UTC days, both included.
export interface DateRange { from: string; to: string }
export type Tally = { label: string; count: number }

export interface EventGroup {
  day: string
  name: AnalyticsEventName
  path: string
  surface: AnalyticsSurface
  // Missing on views saved before these details were recorded.
  referrer?: string
  device?: string
  source?: string
  medium?: string
  campaign?: string
  count: number
}

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10)

export function earliestDay(now = Date.now()): string {
  return isoDay(now - (ANALYTICS_RETENTION_DAYS - 1) * DAY)
}

// Anything missing or out of bounds falls back to the last 30 days or the nearest kept day.
export function parseRange(from: unknown, to: unknown, now = Date.now()): DateRange {
  const today = isoDay(now)
  const day = (value: unknown, fallback: string) => {
    const valid = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && isoDay(Date.parse(value)) === value
    const chosen = valid ? value : fallback
    return chosen < earliestDay(now) ? earliestDay(now) : chosen > today ? today : chosen
  }
  const end = day(to, today)
  const start = day(from, isoDay(Date.parse(end) - 29 * DAY))
  return start <= end ? { from: start, to: end } : { from: end, to: start }
}

export function daysIn({ from, to }: DateRange): string[] {
  const days: string[] = []
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY) days.push(isoDay(time))
  return days
}

// Null when there are too many different pages and tags to add up in one go. Showing part
// of them would look like a real total.
export async function eventGroups(db: Db, { from, to }: DateRange): Promise<EventGroup[] | null> {
  const rows = await db.collection('analyticsEvents').aggregate<{ _id: Omit<EventGroup, 'count'>; count: number }>([
    { $match: { createdAt: { $gte: from, $lt: isoDay(Date.parse(to) + DAY) }, name: { $in: ['page_view', ...FUNNEL_EVENTS] } } },
    { $group: {
      _id: {
        day: { $substrBytes: ['$createdAt', 0, 10] }, name: '$name', path: '$path', surface: '$surface',
        referrer: '$visit.referrer', device: '$visit.device', source: '$visit.source', medium: '$visit.medium', campaign: '$visit.campaign',
      },
      count: { $sum: 1 },
    } },
    { $limit: MAX_GROUPS + 1 },
  ], { maxTimeMS: QUERY_MS }).toArray()
  return rows.length > MAX_GROUPS ? null : rows.map(({ _id, count }) => ({ ..._id, count }))
}

export async function viewsThisWeek(db: Db, now = Date.now()): Promise<number> {
  return db.collection('analyticsEvents').countDocuments(
    { createdAt: { $gte: new Date(now - 7 * DAY).toISOString() }, name: 'page_view' }, { maxTimeMS: QUERY_MS }
  )
}

function areaOf({ path, surface }: EventGroup): string {
  switch (surface) {
    case 'workspace': return 'Bakery workspace'
    case 'shop': return 'Bakery shops'
    case 'site': return 'Bakery websites'
    case 'doughforge':
      switch (path) {
        case '/': return 'Home page'
        case '/demo': return 'Demo'
        // Closed in December 2026. Its old links now open the demo or the workspace.
        case '/studio.html': return 'Studio (closed)'
        case '/sign-up': return 'Sign-up'
        default: return 'Other DoughForge pages'
      }
    default: {
      const exhaustive: never = surface
      return exhaustive
    }
  }
}

function referrerLabel(referrer: string | undefined): string {
  switch (referrer) {
    case undefined: case null: return 'Not recorded'
    case 'direct': return 'Typed in, bookmarked or not shared'
    case 'internal': return 'Another DoughForge page'
    case 'other': return 'Something else'
    default: return referrer
  }
}

function deviceLabel(device: string | undefined): string {
  switch (device) {
    case 'phone': return 'Phone'
    case 'tablet': return 'Tablet'
    case 'desktop': return 'Computer'
    case 'unknown': return 'Unknown'
    default: return 'Not recorded'
  }
}

function tally(groups: EventGroup[], label: (group: EventGroup) => string, most = Infinity): Tally[] {
  const counts = new Map<string, number>()
  for (const group of groups) counts.set(label(group), (counts.get(label(group)) ?? 0) + group.count)
  return [...counts].map(([name, count]) => ({ label: name, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, most)
}

export function pageViewReport(groups: EventGroup[], range: DateRange) {
  const views = groups.filter(({ name }) => name === 'page_view')
  const sum = (rows: EventGroup[]) => rows.reduce((total, { count }) => total + count, 0)
  const byDay = new Map(tally(views, ({ day }) => day).map(({ label, count }) => [label, count]))
  const pageViews = (path: string) => sum(views.filter(view => view.path === path))
  const events = (name: AnalyticsEventName) => sum(groups.filter(group => group.name === name))
  return {
    total: sum(views),
    days: daysIn(range).map((day): Tally => ({ label: day, count: byDay.get(day) ?? 0 })),
    pages: tally(views, ({ path }) => path, 15),
    areas: tally(views, areaOf),
    referrers: tally(views, ({ referrer }) => referrerLabel(referrer), 15),
    campaigns: tally(
      views.filter(({ source, medium, campaign }) => source || medium || campaign),
      ({ source, medium, campaign }) => [source, medium, campaign].map(part => part || '–').join(' / '), 15
    ),
    devices: tally(views, ({ device }) => deviceLabel(device)),
    // How many times each step happened. Nothing links one step to the next person.
    funnel: [
      { label: 'Home page views', count: pageViews('/') },
      { label: 'Demo page views', count: pageViews('/demo') },
      { label: 'Early-access requests', count: events('early_access_requested') },
      { label: 'Accounts created', count: events('signup') },
      { label: 'Bakeries set up', count: events('onboarding_complete') },
    ] satisfies Tally[],
  }
}
