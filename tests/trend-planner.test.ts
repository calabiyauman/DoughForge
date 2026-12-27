import assert from 'node:assert/strict'
import test from 'node:test'
import { GET } from '../app/api/trends/planner/route'
import { addCalendarDays } from '../lib/trends/dates'
import { comparisonWindows, holidayReadings, holidays, planningCalendar } from '../lib/trends/planner'
import type { JsonFetcher } from '../lib/trends/types'
import { vendorGuide } from '../lib/trends/vendorGuide'

const now = new Date('2026-12-26T23:00:00Z')
const holiday = (id: string) => {
  const match = holidays.find(h => h.id === id)
  assert.ok(match)
  return match
}

test('calendar uses Eastern dates, carries prep across New Year and omits past events', () => {
  const { events, today, end } = planningCalendar(new Date('2026-12-27T03:00:00Z'))
  assert.equal(today, '2026-12-26')
  assert.equal(end, '2027-12-31')
  assert.deepEqual(events[0], { id: 'new-year', name: "New Year's Day", planFrom: '2026-12-22', date: '2027-01-01' })
  assert.equal(events.find(e => e.id === 'easter')?.date, '2027-03-28')
  assert.equal(events.find(e => e.id === 'thanksgiving')?.date, '2027-11-25')
  assert.ok(events.every(e => e.date >= today && e.planFrom < e.date))
})

test('history follows the holiday, not the same day of the month or an incomplete year', () => {
  const easter = comparisonWindows(holiday('easter'), now)
  assert.deepEqual(easter.map(w => w.end), ['2026-12-24', '2026-04-05', '2025-04-20', '2024-03-31'])
  assert.equal(easter[2].week, '2025-04-14')
  assert.equal(easter[3].start, '2024-03-18')
  assert.equal(comparisonWindows(holiday('christmas'), now)[1].end, '2025-12-25')
  assert.equal(comparisonWindows(holiday('new-year'), now)[1].week, '2025-12-26')
  assert.equal(comparisonWindows(holiday('thanksgiving'), now)[2].end, '2025-11-27')
})

const simulated: JsonFetcher = async url => {
  const start = url.split('/').at(-2)!
  const day = start.slice(0, 4) + '-' + start.slice(4, 6) + '-' + start.slice(6)
  return { items: Array.from({ length: 14 }, (_, i) => ({
    timestamp: addCalendarDays(day, i).replace(/-/g, '') + '00',
    views: i < 7 ? 10 : 15,
  })).reverse() }
}

test('every listed holiday has relevant topics and compares two full weeks per column', async () => {
  for (const h of holidays) {
    const report = await holidayReadings(h, now, simulated)
    assert.ok(report.rows.length > 0 && report.rows.length <= 5)
    assert.ok(report.complete)
    for (const row of report.rows) {
      assert.equal(row.values.length, 4)
      for (const v of row.values) assert.deepEqual(v, { now: 105, last: 70, change: 50, sampleSize: 14 })
    }
  }
})

test('partial history, outages and zero baselines do not produce synthetic growth', async () => {
  const report = await holidayReadings(holiday('easter'), now, async url => {
    if (url.includes('/Croissant/')) throw new Error('503')
    const data = await simulated(url) as { items: { views: number }[] }
    if (url.endsWith('20260405')) data.items.pop()
    if (url.endsWith('20250420')) data.items[1].views = -1
    if (url.endsWith('20240331')) data.items.forEach(item => { item.views = 0 })
    return data
  })
  assert.equal(report.complete, false)
  assert.deepEqual(report.rows.find(r => r.article === 'Croissant')?.values, [null, null, null, null])
  const carrot = report.rows.find(r => r.article === 'Carrot_cake')!
  assert.equal(carrot.values[0]?.change, 50)
  assert.deepEqual(carrot.values.slice(1), [null, null, { now: 0, last: 0, change: null, sampleSize: 14 }])
})

test('vendor milestones are separate from event dates and stale availability is downgraded', () => {
  const { listings } = vendorGuide('2026-12-26')
  assert.ok(listings.every(l => l.links.length && l.links.every(([, url]) => new URL(url).protocol === 'https:')))
  assert.equal(listings.find(l => l.county === 'Forest')?.status, 'Closed')
  assert.equal(listings.find(l => l.county === 'McKean')?.start, null)
  assert.match(listings.find(l => l.name === 'Elk Expo')!.fee, /2027 fee unknown.*2022/)
  const pittsburgh = (day: string) => vendorGuide(day).listings.find(l => l.county === 'Allegheny')!
  assert.deepEqual(pittsburgh('2026-12-26').milestones.map(m => m.date), ['2027-01-05', '2027-02-27'])
  assert.equal(pittsburgh('2027-01-06').status, 'Apply now')
  assert.equal(pittsburgh('2027-02-28').status, 'Closed')
  const angelic = listings.find(l => l.name === 'Angelic Arts Festival')!
  assert.equal(angelic.status, 'Apply now')
  assert.equal(angelic.milestones[0].date, '2027-01-31')
  assert.equal(angelic.start, '2027-09-11')
  assert.ok(vendorGuide('2027-02-01').listings.every(l => l.status !== 'Apply now'))
  assert.equal(vendorGuide('2027-04-22').listings.find(l => l.start === '2027-04-21')?.status, 'Underway')
  assert.deepEqual(vendorGuide('2028-01-01').listings, [])
})

test('planner serves the calendar independently and rejects arbitrary upstream queries', async () => {
  const base = 'http://localhost/api/trends/planner'
  assert.equal((await GET(new Request(base + '?holiday=unknown'))).status, 400)
  const data = await (await GET(new Request(base))).json()
  assert.ok(data.events.length)
  assert.equal(data.guide.checked, '2026-12-26')
})
