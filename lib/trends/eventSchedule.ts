import { addCalendarDays } from './dates'
import { retainLastGood, type EventScan } from './localEvents'

export function isScheduledRequest(request: Request, secret: string | undefined) {
  return !!secret && request.headers.get('authorization') === `Bearer ${secret}`
}

export function nextCheck(scan: EventScan) {
  if (scan.partial) return addCalendarDays(scan.scanned, 1)
  return addCalendarDays(scan.scanned.slice(0, 8) + '01', 32).slice(0, 8) + '01'
}

// Drain a bounded monthly queue on a daily schedule. The store claims each
// area before network I/O so duplicate ticks skip work already in progress.
type QueuedArea = EventScan | Pick<EventScan, 'zip' | 'radius'>

export async function runBatch(
  claim: () => Promise<QueuedArea | undefined>,
  refresh: (zip: string, wide: boolean) => Promise<EventScan>,
  store: (previous: QueuedArea, incoming: EventScan) => Promise<void>,
) {
  const results = await Promise.allSettled(Array.from({ length: 3 }, async () => {
    const previous = await claim()
    if (!previous) return false
    const scan = await refresh(previous.zip, previous.radius === 200)
    if ('scanned' in previous && retainLastGood(previous, scan) === previous) throw new Error('Partial event refresh')
    await store(previous, scan)
    return true
  }))
  return {
    updated: results.filter(r => r.status === 'fulfilled' && r.value).length,
    failed: results.filter(r => r.status === 'rejected').length,
  }
}
