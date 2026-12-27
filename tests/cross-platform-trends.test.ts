import assert from 'node:assert/strict'
import test from 'node:test'
import { addCalendarDays, trendWindows } from '../lib/trends/dates'
import { momentum } from '../lib/trends/momentum'
import type { Observation, Provider } from '../lib/trends/momentum'
import { collectTrendsWithMomentum, holidayReport } from '../lib/trends/momentumApi'
import { createMomentumReader, forumSignal } from '../lib/trends/momentumFeeds'
import { holidays } from '../lib/trends/planner'
import { fetchMastodonSeries } from '../lib/trends/sources'
import type { JsonFetcher } from '../lib/trends/types'

const now = new Date('2026-12-26T20:00:00Z')
const dates = trendWindows(now)
const end = dates.viewsEnd
const sample = (provider: Provider, recent: number, last: number): Observation =>
  ({ provider, query: 'example', days: 7, end, pair: { now: recent, last } })

test('normalizes unlike units and ranks agreement above disagreement and isolated spikes', () => {
  const views = sample('wikipedia', 20000, 10000)
  const social = sample('mastodon', 20, 10)
  const threads = sample('hn', 20, 10)
  const rising = momentum([views, social, threads])
  assert.equal(rising.score, 33)
  assert.equal(rising.confidence, 'High')
  assert.equal(rising.direction, 'Rising together')
  const falling = momentum([sample('wikipedia', 100, 200), sample('hn', 10, 20)])
  assert.equal(falling.score, -33)
  assert.equal(falling.direction, 'Falling together')
  const split = momentum([views, social, sample('hn', 10, 20)])
  assert.equal(split.direction, 'Conflicting signals')
  assert.equal(split.confidence, 'Low')
  assert.equal(split.score, 16)
  const spike = momentum([views, sample('wikipedia', 1000000, 2)])
  assert.equal(spike.used, 1)
  assert.equal(spike.confidence, 'Low')
  assert.ok(rising.rank > falling.rank && falling.rank > split.rank && split.rank > spike.rank)
})

test('no vote for tiny, zero, negative or absent pairs; original counts remain inspectable', () => {
  const thin = momentum([sample('wikipedia', 300, 0), sample('mastodon', 2, 5), sample('hn', -1, 10)])
  assert.equal(thin.score, null)
  assert.equal(thin.used, 0)
  assert.deepEqual(thin.sources.map(s => s.last), [0, 5, null])
  const partial = momentum([sample('wikipedia', 150, 150), sample('mastodon', 5, 3), sample('hn', 1, 50)])
  assert.equal(partial.direction, 'One source rising')
  assert.equal(partial.confidence, 'Low')
  assert.equal(partial.sources[1].weight, 43)
  assert.equal(partial.score, 8)
  assert.equal(momentum([]).score, null)
})

const before = Date.parse('2026-12-25') / 1000
const thread = (id: number, at: number) => ({ story_id: id, created_at_i: at })
const listing = (hits: unknown[]) => ({ hits, nbHits: hits.length, nbPages: hits.length ? 1 : 0 })

test('forum metadata uses half-open UTC periods, deduplicates threads and rejects truncated results', async () => {
  const data = await forumSignal(async url => {
    const params = new URL(url).searchParams
    assert.equal(params.get('attributesToRetrieve'), 'created_at_i,story_id')
    assert.equal(params.get('restrictSearchableAttributes'), 'comment_text')
    assert.equal(params.get('numericFilters'), `created_at_i>=${before - 14 * 86400},created_at_i<${before}`)
    return listing([thread(1, before - 1), thread(1, before - 2), thread(2, before - 7 * 86400),
      thread(1, before - 7 * 86400 - 1), thread(3, before - 14 * 86400)])
  }, 'sourdough', end, 7, 100)
  assert.deepEqual(data.pair, { now: 2, last: 2 })
  for (const bad of [listing([thread(1, before)]), { hits: [], nbHits: 1 }, listing(Array(100).fill(thread(1, before - 1))), null]) {
    assert.equal((await forumSignal(async () => bad, 'bagel', end, 7, 100)).pair, null)
  }
  assert.deepEqual((await forumSignal(async () => listing([]), 'bagel', end, 7, 100)).pair, { now: 0, last: 0 })
})

const history = dates.socialDays.map((day, i) => ({ day: String(Date.parse(day) / 1000), uses: i < 3 ? '3' : '6' }))
test('invalid, duplicated and missing hashtag days do not silently become zero', async () => {
  for (const bad of [history.slice(1), [...history, history[0]], ...['', null, '-1', '1.5'].map(uses =>
    [{ ...history[0], uses }, ...history.slice(1)])]) {
    const signal = await fetchMastodonSeries(async () => ({ history: bad }), 'bread', dates.socialDays, dates.socialStart, dates.socialEnd)
    assert.equal(signal.uses, null)
  }
})

const mocked: JsonFetcher = async url => {
  if (url.includes('mastodon.social')) return { history }
  if (url.includes('hn.algolia.com')) {
    const bounds = new URL(url).searchParams.get('numericFilters')!.match(/\d+/g)!.map(Number)
    const [start, stop] = bounds
    const size = stop === before ? 8 : 2
    return listing(Array.from({ length: 12 }, (_, i) => thread(i + 1, i < size ? stop - 10 : start)))
  }
  if (url.includes('/per-article/')) {
    const stamp = url.split('/').at(-2)!
    const start = stamp.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
    return { items: Array.from({ length: 29 }, (_, i) => ({
      timestamp: addCalendarDays(start, i).replace(/-/g, '') + '00', views: 100 + i * 50,
    })) }
  }
  throw Error('Context unavailable')
}

test('Radar uses selected reading span and independent fixed posting periods; context has no vote', async () => {
  const feed = await collectTrendsWithMomentum(now, mocked)
  const m = feed.rows[0].momentum
  assert.deepEqual(m[7].sources.map(s => s.days), [7, 3, 28])
  assert.deepEqual(m[14].sources.map(s => s.days), [14, 3, 28])
  assert.equal(m[7].used, 3)
  assert.equal(m[7].direction, 'Rising together')
  assert.ok(JSON.stringify(feed).length < 64000)
})

test('Easter uses only actual event-week counts, not current forum or Mastodon evidence', async () => {
  const easter = holidays.find(h => h.id === 'easter')!
  const report = await holidayReport(easter, now, mocked)
  assert.ok(report.complete)
  for (const row of report.rows) {
    assert.equal(row.momentum[0].direction, 'Rising together')
    assert.deepEqual(row.momentum.slice(1).map(m => m.sources[1].end), ['2026-04-05', '2025-04-20', '2024-03-31'])
    for (const m of row.momentum.slice(1)) {
      assert.deepEqual(m.sources.map(s => s.provider), ['wikipedia', 'hn'])
      assert.deepEqual(m.sources.map(s => s.days), [7, 7])
      assert.equal(m.sources[1].now, 2)
      assert.equal(m.direction, 'Conflicting signals')
    }
  }
  const outage = await holidayReport(easter, now, async url => {
    if (url.includes('/per-article/')) throw Error('unreachable')
    return mocked(url)
  })
  assert.equal(outage.complete, false)
  assert.equal(outage.rows[0].momentum[0].used, 2)
  assert.equal(outage.rows[0].momentum[1].used, 1)
  assert.equal(outage.rows[0].values[0], null)
})

test('coalesces matching Radar and holiday reads and respects limits, cancellation and TTL', async () => {
  let calls = 0
  let time = now.getTime()
  const read = createMomentumReader(async (url, init) => {
    calls++
    assert.ok(init?.signal)
    if (String(url).includes('large')) return new Response(' '.repeat(33000) + '{}')
    if (String(url).includes('rate')) return new Response('', { status: 429, headers: { 'retry-after': '180' } })
    return Response.json({ ok: true })
  }, () => time)(now)
  const wiki = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/Bagel/daily/'
  await Promise.all([read(wiki + '20261211/20261224'), read(wiki + '20261126/20261224')])
  assert.equal(calls, 1)
  const url = 'https://hn.algolia.com/api/v1/search_by_date?query='
  await assert.rejects(read(url + 'large'), /Oversized/)
  await assert.rejects(read(url + 'rate'), /429/)
  time += 120000
  await assert.rejects(read(url + 'other'), /Limited/)
  assert.equal(calls, 3)
  time += 61000
  await read(url + 'other')
  assert.equal(calls, 4)
  time += 14400000
  await read(url + 'other')
  assert.equal(calls, 5)
})
