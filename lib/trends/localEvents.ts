import { addCalendarDays, daysBetween } from './dates'
import { asNumber, asRecord, asString, TRENDS_USER_AGENT } from './http'
import { validZone } from './preferences'

export type EventLead = {
  name: string
  start: string
  place: string
  miles: number
  url: string
  source: string | null
}

export type EventScan = {
  zip: string
  lat: number
  lon: number
  timezone?: string
  radius?: number
  through: string
  scanned: string
  partial: boolean
  capped: boolean
  events: EventLead[]
}

export class UnknownZip extends Error {}
export class ScanLimit extends Error {}

function officialLink(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 500) return null
  try {
    const link = new URL(raw)
    return link.protocol === 'https:' && !link.username && !link.password ? link.href : null
  } catch {
    return null
  }
}

function readLead(raw: unknown, from: string, to: string, radius: number): EventLead | null {
  const item = asRecord(raw)
  const name = asString(item?.title)?.trim()
  const start = asString(asRecord(item?.start)?.date)
  const venue = asRecord(item?.venue)
  const address = asRecord(venue?.address)
  const city = asString(address?.city)
  const region = asString(address?.region)
  const miles = asNumber(item?.distanceMiles)
  const links = asRecord(item?.links)
  const url = officialLink(links?.suumer)
  if (!name || name.length > 180 || !city || !region || item?.status !== 'scheduled' ||
      !url?.startsWith('https://suumer.com/e/') || miles === null || miles < 0 || miles > radius ||
      !start || !/^\d{4}-\d{2}-\d{2}$/.test(start) || start < from || start > to ||
      !Number.isFinite(Date.parse(start)) || addCalendarDays(start, 0) !== start) return null
  // Feed categories also include performances, classes and other non-vendor events.
  if (!/\b(markets?|fest(?:ival)?s?|fairs?|bazaars?|expos?|carnivals?|vendors?|craft shows?|food trucks?|street parties|block part(?:y|ies)|pop[- ]?ups?)\b/i.test(name)) return null
  const place = [asString(venue?.name), city, region].filter(Boolean).join(', ').slice(0, 200)
  return { name, start, place, miles, url, source: officialLink(links?.source) }
}

async function fetchPage(url: string, timeout: number) {
  const response = await fetch(url, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': TRENDS_USER_AGENT, Accept: 'application/json' },
  })
  if (response.status === 400 && (await response.json()).error?.code === 'zip_unknown') throw new UnknownZip()
  if (!response.ok) throw new Error('Event feed unavailable')
  return response.json() as Promise<unknown>
}

export async function scanEvents(zip: string, today: string, request = fetchPage, radius: 50 | 200 = 50): Promise<EventScan> {
  if (!/^\d{5}$/.test(zip)) throw new UnknownZip()
  const found = new Map<string, EventLead>()
  const through = addCalendarDays(today, 365)
  const expires = Date.now() + 7500
  let center: { lat: number; lon: number; timezone?: string } | undefined
  let partial = false
  let capped = false
  async function page(from: string, category: string, distance: number) {
    const to = addCalendarDays(from, 60)
    const params = new URLSearchParams({ zip, category, from, to, status: 'scheduled', radius: String(distance), limit: '50' })
    try {
      const remaining = expires - Date.now()
      if (remaining <= 0) throw new Error()
      const data = asRecord(await request('https://suumer.com/api/v1/events?' + params, Math.min(3500, remaining)))
      const query = asRecord(data?.query)
      const origin = asRecord(query?.origin)
      const lat = asNumber(origin?.lat)
      const lon = asNumber(origin?.lon)
      if (origin?.zip !== zip || lat === null || lon === null || !Array.isArray(data?.events)) throw new Error()
      center = { lat, lon, timezone: validZone(query?.timeZone) ? query.timeZone : undefined }
      capped ||= !!data.nextCursor
      for (const raw of data.events.slice(0, 50)) {
        const lead = readLead(raw, from, to, distance)
        if (lead) found.set(`${lead.start}|${lead.name.toLowerCase()}|${lead.place.toLowerCase()}`, lead)
      }
    } catch (error) {
      if (error instanceof UnknownZip) throw error
      partial = true
    }
  }
  // Retain the inner search even on wider scans so city results don't crowd out local leads.
  for (const offset of [0, 183]) {
    await Promise.all([0, 61, 122].flatMap(days =>
      ['markets', 'festivals'].flatMap(category => (radius === 200 ? [50, 200] : [50])
        .map(distance => page(addCalendarDays(today, offset + days), category, distance)))))
  }
  if (!center) throw new Error('No valid event feeds')
  const events = [...found.values()].sort((a, b) => a.start.localeCompare(b.start) || a.miles - b.miles)
  return { zip, ...center, radius, through, scanned: today, partial, capped, events }
}

export function due(scan: EventScan, today: string) {
  return scan.scanned.slice(0, 7) !== today.slice(0, 7) || (scan.partial && daysBetween(scan.scanned, today) > 0)
}

// A partial response must not silently remove previously seen events. Keep
// the previous snapshot intact until the provider can complete the scan.
export function retainLastGood(previous: EventScan | undefined, incoming: EventScan) {
  return incoming.partial && previous && !previous.partial ? previous : incoming
}
