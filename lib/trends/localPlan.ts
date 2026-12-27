import type { Location } from '@/lib/workspace/types'
import { areaWeather } from './areaWeather'
import { localIsoDate } from './dates'
import { ScanLimit, UnknownZip, type EventScan } from './localEvents'
import { planningCalendar } from './planner'
import { preferences, usRegion, validZone } from './preferences'
import { recommendEvents } from './recommendEvents'

type LoadScan = (zip: string, day: string, wide: boolean) => Promise<{ scan: EventScan; background: boolean }>

export async function localPlan(location: Pick<Location, 'region' | 'events'>, timezone: string, now: Date,
  load: LoadScan, weather = areaWeather) {
  const region = usRegion(location.region)
  const prefs = preferences(location.events)
  const fallback = validZone(timezone) ? timezone : 'UTC'
  const base = { calendar: planningCalendar(now, fallback), region, area: null }
  if (!prefs?.enabled) return { ...base, notice: 'Local discovery is off. Enable it with a US ZIP in Bakery profile.' }
  const wide = (prefs.stretch ?? prefs.miles) > 50
  const [context, result] = await Promise.all([
    weather(prefs.zip).catch(() => null),
    load(prefs.zip, localIsoDate(now, fallback), wide).catch((error: unknown) => ({
      scan: undefined, background: false, error,
    })),
  ])
  if (region && context && context.region !== region) {
    return { ...base, notice: 'ZIP and state do not match. Check this location in Bakery profile.' }
  }
  const scan = result.scan?.zip === prefs.zip ? result.scan : undefined
  const center = context ?? scan
  const notice = 'error' in result && result.error instanceof ScanLimit ? 'Busy area feed. Retry in a minute.'
    : 'error' in result && result.error instanceof UnknownZip ? 'ZIP not found by the event feed. Check the ZIP.'
    : !scan ? 'Live event listings unavailable. Retry later.' : ''
  if (!center) return { ...base, notice }
  const zone = context?.timezone ?? scan?.timezone
  const calendar = planningCalendar(now, validZone(zone) ? zone : fallback)
  return {
    calendar, notice, region: context?.region || region,
    area: {
      ...recommendEvents(calendar.today, prefs, center, scan),
      zip: prefs.zip, miles: prefs.miles, stretchMiles: prefs.stretch, inferredZone: validZone(zone), city: context?.city,
      forecast: context?.forecast ?? [], weatherUrl: context?.source, weatherAt: context?.asOf,
      scanned: scan?.scanned, through: scan?.through, partial: scan?.partial,
      capped: scan?.capped, background: result.background,
    },
  }
}

export type LocalPlan = Awaited<ReturnType<typeof localPlan>>
