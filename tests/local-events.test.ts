import assert from 'node:assert/strict'
import test from 'node:test'
import { addCalendarDays } from '../lib/trends/dates'
import { isScheduledRequest, nextCheck, runBatch } from '../lib/trends/eventSchedule'
import { due, retainLastGood, scanEvents, UnknownZip } from '../lib/trends/localEvents'

const today = '2026-12-26'
const zip = '15845'
const sample = {
  title: 'Winter Farmers Market', status: 'scheduled', start: { date: '2027-01-05' },
  venue: { name: 'Demo Hall', address: { city: 'Demo City', region: 'PA' } },
  distanceMiles: 12, links: { suumer: 'https://suumer.com/e/demo', source: 'https://example.org/' },
}
const page = { query: { origin: { zip, lat: 41, lon: -78 } }, events: [sample] }

test('ZIP search covers 366 dates once per category, filtering and deduplicating lead dates', async () => {
  const calls: URL[] = []
  const scan = await scanEvents(zip, today, async url => {
    calls.push(new URL(url))
    return { ...page, nextCursor: 'more', events: [
      sample, sample, { ...sample, title: 'Closed fair', status: 'cancelled' },
      { ...sample, title: 'Other fair', distanceMiles: 51 },
      { ...sample, title: 'Class' },
      { ...sample, title: 'Other market', links: { suumer: 'https://example.org/' } },
      { ...sample, title: 'Safe festival', links: { ...sample.links, source: 'javascript:alert(1)' } },
    ] }
  })
  assert.equal(calls.length, 12)
  assert.ok(calls.every(url => url.origin === 'https://suumer.com' && url.searchParams.get('zip') === zip))
  const intervals = calls.filter(url => url.searchParams.get('category') === 'markets')
  assert.equal(intervals.length, 6)
  intervals.forEach((url, i) => {
    assert.equal(url.searchParams.get('from'), addCalendarDays(today, i * 61))
    assert.equal(url.searchParams.get('to'), addCalendarDays(today, i * 61 + 60))
  })
  assert.equal(scan.through, '2027-12-26')
  assert.equal(scan.capped, true)
  assert.equal(scan.partial, false)
  assert.equal(scan.events.length, 2)
  assert.equal(scan.events.find(e => e.name === 'Safe festival')?.source, null)
  assert.equal(due(scan, '2026-12-31'), false)
  assert.equal(due(scan, '2027-01-01'), true)
})

test('monthly refresh keeps prior complete results on partial outages and supports empty areas', async () => {
  const previous = await scanEvents(zip, today, async () => page)
  const partial = await scanEvents(zip, '2027-01-01', async url => {
    if (url.includes('markets')) throw new Error()
    return page
  })
  assert.equal(partial.partial, true)
  assert.equal(due(partial, '2027-01-02'), true)
  assert.equal(retainLastGood(previous, partial), previous)
  const empty = await scanEvents(zip, today, async () => ({ ...page, events: [] }))
  assert.equal(empty.events.length, 0)
  assert.equal(retainLastGood(previous, empty), empty)
  await assert.rejects(scanEvents(zip, today, async () => ({})), /No valid event feeds/)
  await assert.rejects(scanEvents('wrong', today), UnknownZip)
})

test('schedule rejects missing credentials and isolates failures within a monthly batch', async () => {
  const path = 'http://localhost/api/cron/event-scans'
  assert.equal(isScheduledRequest(new Request(path), undefined), false)
  assert.equal(isScheduledRequest(new Request(path), 'testing'), false)
  assert.equal(isScheduledRequest(new Request(path, { headers: { authorization: 'Bearer testing' } }), 'testing'), true)
  const scan = await scanEvents(zip, today, async () => page)
  assert.equal(nextCheck(scan), '2027-01-01')
  assert.equal(nextCheck({ ...scan, partial: true }), '2026-12-27')
  const queue = [scan, { ...scan, zip: '16735' }, { ...scan, zip: '97204' }, { ...scan, zip: '15146' }]
  const saved: string[] = []
  const result = await runBatch(async () => queue.shift(), async area => {
    if (area === '16735') throw new Error('Offline')
    return { ...scan, zip: area, partial: area === '97204' }
  }, async (_, fresh) => { saved.push(fresh.zip) })
  assert.deepEqual(result, { updated: 1, failed: 2 })
  assert.deepEqual(saved, [zip])
  assert.equal(queue.length, 1)
})
