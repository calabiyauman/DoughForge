import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoDb } from '@/lib/workspace/mongo'
import { addCalendarDays } from './dates'
import { nextCheck, runBatch } from './eventSchedule'
import { due, retainLastGood, scanEvents, ScanLimit, type EventScan } from './localEvents'
import { preferences } from './preferences'
import type { Location } from '@/lib/workspace/types'

// A shared public-area cache, never a subscription tied to a user or bakery.
type Area = { _id: string; scan?: EventScan; lastUsed: string; nextCheck: string }
const cache = new Map<string, EventScan>()
const running = new Map<string, Promise<EventScan>>()
let starts: number[] = []

export function backgroundEnabled() {
  return !!process.env.CRON_SECRET && isWorkspaceConfigured()
}

async function collection() {
  return (await getMongoDb()).collection<Area>('public_event_areas')
}

const areaKey = (zip: string, wide: boolean) => wide ? `${zip}:wide` : zip

export async function queueAreas(locations: Location[], today: string) {
  if (!backgroundEnabled()) return
  const keys = new Set<string>()
  for (const location of locations) {
    const prefs = preferences(location.events)
    if (prefs?.enabled) keys.add(areaKey(prefs.zip, (prefs.stretch ?? prefs.miles) > 50))
  }
  if (!keys.size) return
  const areas = await collection()
  await Promise.all([...keys].map(_id => areas.updateOne({ _id }, {
    $max: { lastUsed: today }, $setOnInsert: { nextCheck: today },
  }, { upsert: true })))
}

function refresh(zip: string, today: string, wide: boolean) {
  const key = areaKey(zip, wide)
  const pending = running.get(key)
  if (pending) return pending
  starts = starts.filter(t => Date.now() - t < 60_000)
  // 12 requests per search, two searches for wide areas. Leave headroom for retries.
  if (starts.length + (wide ? 2 : 1) > 8) throw new ScanLimit()
  starts.push(Date.now())
  if (wide) starts.push(Date.now())
  const job = scanEvents(zip, today, undefined, wide ? 200 : 50).finally(() => running.delete(key))
  running.set(key, job)
  return job
}

export async function localCalendar(zip: string, today: string, wide = false) {
  const key = areaKey(zip, wide)
  const areas = backgroundEnabled() ? await collection() : null
  const stored = areas ? await areas.findOne({ _id: key }) : null
  const previous = areas ? stored?.scan : cache.get(key)
  if (previous && !due(previous, today)) {
    if (areas && stored?.lastUsed !== today) await areas.updateOne({ _id: key }, { $max: { lastUsed: today } })
    return { scan: previous, background: !!areas }
  }
  const incoming = await refresh(zip, today, wide).catch(error => {
    if (previous) return previous
    throw error
  })
  const scan = retainLastGood(previous, incoming)
  if (scan !== previous) {
    if (areas) {
      await areas.updateOne({ _id: key }, {
        $set: { scan, nextCheck: nextCheck(scan) }, $max: { lastUsed: today },
      }, { upsert: true })
    } else {
      cache.set(key, scan)
      if (cache.size > 64) cache.delete(cache.keys().next().value!)
    }
  }
  return { scan, background: !!areas }
}

// The daily tick drains a bounded queue of monthly work. A one-day claim
// prevents double execution and permits retry on the next tick after failure.
export async function runDueScans(today: string) {
  const areas = await collection()
  await areas.deleteMany({ lastUsed: { $lt: addCalendarDays(today, -90) } })
  return runBatch(
    async () => {
      const row = await areas.findOneAndUpdate({ nextCheck: { $lte: today } }, {
        $set: { nextCheck: addCalendarDays(today, 1) },
      }, { sort: { nextCheck: 1, _id: 1 }, returnDocument: 'before' })
      if (!row) return
      return row.scan ?? { zip: row._id.slice(0, 5), radius: row._id.endsWith(':wide') ? 200 : 50 }
    },
    (zip, wide) => refresh(zip, today, wide),
    async (previous, scan) => {
      const condition = 'scanned' in previous ? previous.scanned : { $exists: false }
      await areas.updateOne({ _id: areaKey(previous.zip, previous.radius === 200), 'scan.scanned': condition }, {
        $set: { scan, nextCheck: nextCheck(scan) },
      })
    },
  )
}
