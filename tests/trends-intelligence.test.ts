import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { collectTrends, trendsCacheControl } from '../lib/trends/collect'
import { classifyPattern, confidenceForRow } from '../lib/trends/pattern'
import { defaultFetchJson } from '../lib/trends/http'
import { easterSunday, occasionsAround, seasonalSignalForTopic } from '../lib/trends/seasonal'
import { collectBluesky, createBlueskyStore, fetchBlueskySearch } from '../lib/trends/sources'
import { TREND_TOPICS } from '../lib/trends/topics'
import type { BlueskySignal, JsonFetcher, MastodonSignal, SeasonalSignal, WikipediaSignal } from '../lib/trends/types'
import { seriesStat } from '../lib/trends/stats'

const NOW = new Date('2026-12-25T17:00:00.000Z')

function wikiSignal(views: number[] | null): WikipediaSignal {
  return {
    status: views ? 'ok' : 'unavailable',
    source: 'English Wikipedia pageviews, human traffic, worldwide',
    article: 'Gingerbread',
    views,
    start: '2026-11-26',
    end: '2026-12-23',
    sampleSize: views?.length ?? 0,
    totalViews: views ? views.reduce((sum, value) => sum + value, 0) : null,
    recent: seriesStat(views, 7),
    reason: views ? null : 'Wikipedia pageviews unavailable.',
  }
}

function mastodonSignal(uses: number[] | null): MastodonSignal {
  return {
    status: uses ? 'ok' : 'unavailable',
    source: 'mastodon.social public hashtag history',
    tag: 'gingerbread',
    uses,
    start: '2026-12-19',
    end: '2026-12-24',
    sampleSize: uses?.length ?? 0,
    totalUses: uses ? uses.reduce((sum, value) => sum + value, 0) : null,
    recent: seriesStat(uses, 3),
    reason: uses ? null : 'Mastodon hashtag history unavailable.',
  }
}

function blueskySignal(overrides: Partial<BlueskySignal> = {}): BlueskySignal {
  return {
    status: 'ok',
    source: 'Public Bluesky post search, last 7 days',
    query: 'gingerbread',
    posts: 40,
    authors: 35,
    likeSum: 20,
    replySum: 8,
    returned: 60,
    capped: false,
    adequate: true,
    start: '2026-12-18',
    end: '2026-12-25',
    coversFrom: '2026-12-18',
    checkedAt: NOW.toISOString(),
    stale: false,
    examples: [],
    reason: null,
    ...overrides,
  }
}

const noBluesky = blueskySignal({ status: 'unavailable', posts: null, adequate: false, reason: 'Not read.' })
const gingerbreadTopic = TREND_TOPICS.find((topic) => topic.name === 'Gingerbread')!
const SINCE = '2026-12-18T16:00:00.000Z'

const didFor = (n: number) => 'did:plc:' + 'abcdefghijklmnopqrstuvwx'.slice(0, 22) + 'abcdefgh'[Math.floor(n / 8) % 8] + 'abcdefgh'[n % 8]

function post(n: number, text: string, extra: Record<string, unknown> = {}, record: Record<string, unknown> = {}) {
  const did = didFor(n)
  return {
    uri: `at://${did}/app.bsky.feed.post/post${n}`,
    author: { did, handle: 'baker.example', displayName: 'Private Name' },
    record: { text, createdAt: '2026-12-24T12:00:00.000Z', ...record },
    likeCount: 2,
    replyCount: 1,
    labels: [],
    ...extra,
  }
}

const read = (posts: unknown[], extra: Record<string, unknown> = {}) =>
  fetchBlueskySearch(async () => ({ posts, ...extra }), gingerbreadTopic, SINCE, NOW)

/** A reply in which every post names whichever product was searched for. */
const goodReply = (url: string, count = 25) => {
  const query = new URL(url).searchParams.get('q')!.replace(/"/g, '')
  return { posts: Array.from({ length: count }, (_, i) => post(i, `Baking ${query} number ${i}`)) }
}

function seasonal(inSeason: boolean): SeasonalSignal {
  return {
    status: 'ok',
    source: 'DoughForge bakery occasion calendar (US dates, America/New_York)',
    inSeason,
    occasions: inSeason ? [{ id: 'christmas', name: 'Christmas and holiday baking', date: '2026-12-25', daysUntil: 0 }] : [],
    reason: inSeason ? null : 'No listed bakery occasion window is open for this topic today.',
  }
}

function risingSeries(): number[] {
  return Array.from({ length: 28 }, (_, i) => 470 + i * 18)
}

function spikeSeries(): number[] {
  return Array.from({ length: 28 }, (_, i) => (i >= 25 ? 1800 : 500))
}

function steadySeries(): number[] {
  return Array.from({ length: 28 }, () => 900)
}

test('keeps the original 12 bakery topics', () => {
  assert.equal(TREND_TOPICS.length, 12)
  assert.deepEqual(TREND_TOPICS.map((topic) => topic.name), [
    'Cinnamon rolls',
    'Sourdough',
    'Croissants',
    'Chocolate chip cookies',
    'Cheesecake',
    'Cupcakes',
    'Bagels',
    'Macarons',
    'Tiramisu',
    'Carrot cake',
    'Brownies',
    'Gingerbread',
  ])
})

test('seasonal calendar marks Christmas gingerbread demand on 25 Dec 2026', () => {
  const occasions = occasionsAround(NOW)
  assert.ok(occasions.some((occasion) => occasion.id === 'christmas' && occasion.date === '2026-12-25'))
  const gingerbread = TREND_TOPICS.find((topic) => topic.name === 'Gingerbread')
  assert.ok(gingerbread)
  const signal = seasonalSignalForTopic(gingerbread, NOW)
  assert.equal(signal.inSeason, true)
  assert.equal(easterSunday(2026), '2026-04-05')
})

test('separates a seasonal climb from a short spike', () => {
  const seasonalPattern = classifyPattern({
    wikipedia: wikiSignal(risingSeries()),
    mastodon: mastodonSignal([2, 2, 3, 2, 4, 3]),
    seasonal: seasonal(true),
  })
  const spikePattern = classifyPattern({
    wikipedia: wikiSignal(spikeSeries()),
    mastodon: mastodonSignal([1, 1, 1, 1, 1, 1]),
    seasonal: seasonal(false),
  })
  const mixedPattern = classifyPattern({
    wikipedia: wikiSignal(spikeSeries()),
    mastodon: mastodonSignal([1, 1, 1, 8, 9, 8]),
    seasonal: seasonal(true),
  })
  const steadyPattern = classifyPattern({
    wikipedia: wikiSignal(steadySeries()),
    mastodon: mastodonSignal([1, 1, 1, 1, 1, 1]),
    seasonal: seasonal(false),
  })
  const missing = classifyPattern({
    wikipedia: wikiSignal(null),
    mastodon: mastodonSignal(null),
    seasonal: seasonal(false),
  })

  assert.equal(seasonalPattern.kind, 'seasonal')
  assert.equal(spikePattern.kind, 'spike')
  assert.equal(mixedPattern.kind, 'mixed')
  assert.equal(steadyPattern.kind, 'steady')
  assert.equal(missing.kind, 'unavailable')
})

test('confidence stays honest when discussion search is unavailable', () => {
  const confidence = confidenceForRow({
    wikipedia: wikiSignal(risingSeries()),
    mastodon: mastodonSignal([2, 2, 3, 2, 4, 3]),
    bluesky: noBluesky,
    seasonal: seasonal(true),
  })
  assert.equal(confidence.level, 'high')
  assert.equal(confidence.availableSources, 3)
  assert.equal(confidence.attemptedSources, 4)
})

test('collectTrends keeps rows and marks failed sources unavailable', async () => {
  const fetchJson: JsonFetcher = async (url) => {
    if (url.includes('wikimedia.org/api/rest_v1/metrics/pageviews/per-article') && url.includes('Gingerbread')) {
      const stamps = []
      for (let i = 29; i >= 2; i--) {
        const stamp = new Date(NOW.getTime() - 86400000 * i).toISOString().slice(0, 10).split('-').join('')
        stamps.push({ timestamp: stamp + '00', views: 500 + (29 - i) * 10 })
      }
      return { items: stamps }
    }
    if (url.includes('mastodon.social/api/v1/tags/gingerbread')) {
      return {
        history: Array.from({ length: 7 }, (_, i) => ({
          day: String(Math.floor((NOW.getTime() - 86400000 * (6 - i)) / 1000)),
          uses: String(i + 1),
        })),
      }
    }
    assert.doesNotMatch(url, /reddit/)
    if (url.includes('api.bsky.app')) throw new Error('403')
    if (url.includes('pageviews/top')) {
      return {
        items: [{
          articles: [
            { article: 'Christmas', views: 22000, rank: 226 },
            { article: 'Steven_Spielberg', views: 12000, rank: 511 },
            { article: 'Main_Page', views: 999999, rank: 1 },
          ],
        }],
      }
    }
    if (url.includes('feed/featured')) return { mostread: { articles: [] } }
    throw new Error('404')
  }

  const payload = await collectTrends({ now: NOW, fetchJson, blueskyStore: createBlueskyStore() })
  assert.equal(payload.rows.length, 12)
  const gingerbread = payload.rows.find((row) => row.name === 'Gingerbread')
  const sourdough = payload.rows.find((row) => row.name === 'Sourdough')
  assert.ok(gingerbread)
  assert.ok(sourdough)
  assert.equal(gingerbread.views?.length, 28)
  assert.equal(gingerbread.social?.length, 6)
  assert.equal(gingerbread.customer.wikipedia.status, 'ok')
  assert.equal(gingerbread.bakery.mastodon.status, 'ok')
  assert.equal(gingerbread.customer.bluesky.status, 'unavailable')
  assert.equal(gingerbread.customer.bluesky.posts, null)
  const report = payload.sources.find((source) => source.id === 'bluesky-search')
  assert.equal(report?.status, 'unavailable')
  assert.match(report?.coverage ?? '', /^0 of 12/)
  assert.doesNotMatch(JSON.stringify([report, gingerbread.customer.bluesky]), /403|reddit/i)
  assert.equal(trendsCacheControl(payload), 'public, s-maxage=300')
  assert.equal(sourdough.views, null)
  assert.equal(sourdough.customer.wikipedia.status, 'unavailable')
  assert.equal(payload.demand.weather.status, 'unavailable')
  assert.equal(payload.demand.weather.location, null)
  assert.match(payload.demand.weather.reason ?? '', /ZIP/)
  assert.equal(payload.demand.popularReading.status, 'ok')
  assert.ok(payload.demand.popularReading.matches.some((match) => match.article === 'Christmas'))
  assert.equal(payload.demand.popularReading.matches.some((match) => /spielberg|brosnan/i.test(match.article)), false)
  assert.ok(payload.sources.some((source) => source.id === 'google-trends' && source.status === 'unavailable'))
  assert.ok(payload.sources.some((source) => source.role === 'customer'))
  assert.ok(payload.sources.some((source) => source.role === 'bakery'))
  assert.equal(payload.viewsEnd, '2026-12-23')
  assert.equal(payload.socialEnd, '2026-12-24')
})

test('only a current, adequate Bluesky sample can raise confidence', () => {
  const rate = (bluesky: BlueskySignal, inSeason = false) => confidenceForRow({
    wikipedia: wikiSignal(steadySeries()), mastodon: mastodonSignal([1, 1, 1, 1, 1, 1]), bluesky, seasonal: seasonal(inSeason),
  })
  assert.equal(rate(blueskySignal()).level, 'high')
  assert.match(rate(blueskySignal()).reason, /conversation/)
  assert.equal(rate(noBluesky).level, 'medium')
  assert.equal(rate(blueskySignal({ posts: 3, adequate: false })).level, 'medium')
  assert.equal(rate(blueskySignal({ stale: true, adequate: false })).level, 'medium')
  assert.equal(rate(noBluesky, true).level, 'high')
  assert.match(rate(noBluesky, true).reason, /seasonal window/)
  const only = (bluesky: BlueskySignal) => confidenceForRow({
    wikipedia: wikiSignal(null), mastodon: mastodonSignal(null), bluesky, seasonal: seasonal(true),
  }).level
  assert.equal(only(blueskySignal()), 'low')
  assert.equal(only(blueskySignal({ adequate: false })), 'unavailable')
})

test('Bluesky sample keeps relevant posts and drops labelled, repeated, off-topic and out-of-range ones', async () => {
  let asked = ''
  const kept = [post(1, 'Fresh gingerbread today'), post(2, 'Our Gingerbread, again')]
  const signal = await fetchBlueskySearch(async (url) => {
    asked = url
    return { posts: [
      ...kept,
      post(1, 'Fresh gingerbread today! https://example.com/a'),
      post(3, 'A photo of my tree'),
      post(4, 'LEGO gingerbread set review'),
      post(5, 'gingerbread nsfw'),
      post(6, 'gingerbread', { labels: [{ val: 'porn' }] }),
      post(7, 'gingerbread', { author: { did: didFor(7), labels: [{ val: '!no-unauthenticated' }] } }),
      post(8, 'gingerbread', {}, { labels: { values: [{ val: 'nudity' }] } }),
      post(9, 'gingerbread', {}, { createdAt: '2020-01-01T00:00:00Z' }),
      post(10, 'gingerbread', {}, { createdAt: '2030-01-01T00:00:00Z' }),
      null, { uri: 4 },
    ] }
  }, gingerbreadTopic, SINCE, NOW)
  const url = new URL(asked)
  assert.equal(url.origin + url.pathname, 'https://api.bsky.app/xrpc/app.bsky.feed.searchPosts')
  assert.deepEqual(Object.fromEntries(url.searchParams), { q: 'gingerbread', sort: 'latest', since: SINCE, lang: 'en', limit: '100' })
  assert.deepEqual([signal.status, signal.posts, signal.authors, signal.likeSum, signal.replySum], ['ok', 2, 2, 4, 2])
  assert.equal(signal.capped, false)
  assert.equal(signal.adequate, false)
  assert.doesNotMatch(JSON.stringify(signal), /Private Name|baker\.example/)

  const brownies = TREND_TOPICS.find((topic) => topic.name === 'Brownies')!
  const mixed = await fetchBlueskySearch(async () => ({ posts: [post(1, 'Fudge brownies'), post(2, 'I was in Brownies and Guides')] }), brownies, SINCE, NOW)
  assert.equal(mixed.posts, 1)
})

test('a full sample is marked as capped and never as a total', async () => {
  const posts = Array.from({ length: 100 }, (_, i) => post(i % 64, 'gingerbread batch ' + i))
  const full = await read(posts, { hitsTotal: 4555, cursor: 'next' })
  assert.equal(full.capped, true)
  assert.equal(full.posts, 100)
  assert.equal(full.coversFrom, '2026-12-24')
  assert.equal(full.adequate, true)
  assert.doesNotMatch(JSON.stringify(full), /4555/)
  assert.equal((await read(posts.slice(0, 5), { cursor: 'next' })).capped, true)
  const empty = await read([])
  assert.deepEqual([empty.status, empty.posts, empty.adequate], ['ok', 0, false])
})

test('one failed or malformed topic does not stop the other searches', async () => {
  const store = createBlueskyStore()
  let calls = 0
  const flaky: JsonFetcher = async (url) => {
    calls++
    const query = new URL(url).searchParams.get('q')
    if (query === 'sourdough') throw new Error('500')
    if (query === 'bagels') return { message: 'unexpected' }
    if (query === 'tiramisu') return { posts: [{ nonsense: true }] }
    return goodReply(url)
  }
  const signals = await collectBluesky(flaky, TREND_TOPICS, NOW, store)
  assert.equal(calls, 12)
  assert.equal(signals.filter((signal) => signal.status === 'ok' && signal.adequate).length, 9)
  assert.deepEqual(TREND_TOPICS.filter((_, i) => signals[i].status !== 'ok').map((topic) => topic.name), ['Sourdough', 'Bagels', 'Tiramisu'])

  await collectBluesky(flaky, TREND_TOPICS, NOW, store)
  assert.equal(calls, 12, 'repeat visits reuse readings and wait before retrying failures')
  await collectBluesky(flaky, TREND_TOPICS, new Date(NOW.getTime() + 6 * 60_000), store)
  assert.equal(calls, 15, 'only failed topics are retried')
})

test('simultaneous visits share one set of searches', async () => {
  const store = createBlueskyStore()
  let calls = 0
  const slow: JsonFetcher = async (url) => { calls++; return goodReply(url) }
  await Promise.all([1, 2, 3].map(() => collectBluesky(slow, TREND_TOPICS, NOW, store)))
  assert.equal(calls, 12)
})

for (const status of ['403', '429']) {
  test(`a ${status} pauses Bluesky and falls back to the dated last reading without post text`, async () => {
    const store = createBlueskyStore()
    let calls = 0
    const refuse: JsonFetcher = async () => { calls++; throw new Error(status) }
    const cold = await collectBluesky(refuse, TREND_TOPICS, NOW, store)
    assert.ok(calls <= 3)
    assert.ok(cold.every((signal) => signal.status === 'unavailable' && signal.posts === null))
    const before = calls
    await collectBluesky(refuse, TREND_TOPICS, new Date(NOW.getTime() + 10 * 60_000), store)
    assert.equal(calls, before, 'no requests during the pause')

    const warm = createBlueskyStore()
    await collectBluesky(async (url) => goodReply(url), TREND_TOPICS, NOW, warm)
    const later = await collectBluesky(refuse, TREND_TOPICS, new Date(NOW.getTime() + 86_400_000), warm)
    for (const signal of later) {
      assert.deepEqual([signal.status, signal.stale, signal.adequate, signal.posts, signal.end], ['ok', true, false, 25, '2026-12-25'])
      assert.deepEqual(signal.examples, [])
      assert.match(signal.reason ?? '', /last good reading, from 2026-12-25/)
      assert.doesNotMatch(signal.reason ?? '', new RegExp(status))
    }
    const expired = await collectBluesky(refuse, TREND_TOPICS, new Date(NOW.getTime() + 5 * 86_400_000), warm)
    assert.ok(expired.every((signal) => signal.status === 'unavailable'))
  })
}

// Runs the page's own rendering functions rather than a copy of them.
const studio = readFileSync(path.join(__dirname, '..', 'public', 'studio.html'), 'utf8')
const pageCode = [
  "const esc=" + studio.match(/esc=(s=>String.*?\+';'\))/)![1],
  "const num=n=>n==null?'—':n.toLocaleString('en-US')",
  ...['discussionText', 'discussionBoard', 'savedReading', 'sourceBoard'].map((name) => studio.split(/\r?\n/).find((line) => line.startsWith('function ' + name + '('))!),
].join('\n')
const page = (expression: string, values: Record<string, unknown>): string => vm.runInNewContext(pageCode + '\n' + expression, values)

test('hostile post text stays inert and only bsky.app links are shown', async () => {
  const signal = await read([
    post(1, 'baked gingerbread <img src=x onerror="alert(1)">\u202e\u0000 \'quoted\''),
    post(2, 'gingerbread two', { uri: 'javascript:alert(1)' }),
    post(3, 'gingerbread three', { author: { did: 'did:web:x/../../evil"onclick=' } }),
    post(4, 'baked gingerbread ' + '🍪'.repeat(300)),
    post(5, 'homemade gingerbread five'),
    post(6, 'gingerbread in passing', { likeCount: 900 }),
  ])
  assert.equal(signal.posts, 6)
  assert.equal(signal.examples.length, 3)
  assert.doesNotMatch(JSON.stringify(signal.examples), /in passing/)
  for (const example of signal.examples) {
    assert.match(example.url, /^https:\/\/bsky\.app\/profile\/did:plc:[a-z2-7]{24}\/post\/[\w-]+$/)
    assert.ok(Array.from(example.excerpt).length <= 140)
    assert.doesNotMatch(example.excerpt, /[\u0000-\u001f\u202e]/)
  }
  const bad = { excerpt: 'bad', date: '', likes: 0, replies: 0, url: 'javascript:alert(1)' }
  const html = page('discussionBoard(r)', { r: { customer: { bluesky: { ...signal, examples: [bad, ...signal.examples] } } } })
  assert.doesNotMatch(html, /<img|javascript:|onerror="/)
  assert.match(html, /&#60;img/)
})

test('page wording separates samples from totals and tolerates readings saved before Bluesky', () => {
  const show = (bluesky: BlueskySignal) => page('discussionBoard(r)+discussionText(r)', { r: { customer: { bluesky } } })
  assert.match(show(blueskySignal({ capped: true, returned: 100 })), /a sample, not a total.*full sample, not a total/)
  assert.match(show(blueskySignal()), /all 60 matches/)
  assert.match(show(blueskySignal({ stale: true, reason: 'Last good reading.' })), /Last good reading.*last read 2026-12-25/)

  const old = { rows: [{ name: 'Bagels', customer: { reddit: { status: 'unavailable', reason: 'Reddit public JSON unavailable (403).' } } }, { name: 'Older still' }],
    sources: [{ id: 'reddit-search', name: 'Public Reddit search', role: 'customer', status: 'unavailable', coverage: '0 of 12', reason: '(403)' }] }
  for (const r of old.rows) {
    assert.match(page('discussionText(r)', { r }), /not in this saved reading/)
    assert.doesNotMatch(page('discussionBoard(r)', { r }), /reddit|403|undefined/i)
  }
  assert.doesNotMatch(page('sourceBoard()', { feed: old }), /reddit|403/i)
  assert.equal(page('savedReading(f).rows.length', { f: old }), 2)

  const example = { excerpt: 'post words', date: '2026-12-24', likes: 1, replies: 0, url: 'https://bsky.app/profile/x/post/y' }
  const saved = page('JSON.stringify(savedReading(f))', { f: { rows: [{ customer: { bluesky: blueskySignal({ examples: [example] }) } }] } })
  assert.doesNotMatch(saved, /post words|bsky\.app/)
})

test('raw Bluesky replies stay out of the fetch cache while other sources keep it', async (t) => {
  const calls: Array<{ cache?: string; next?: { revalidate: number } }> = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: { cache?: string; next?: { revalidate: number } }) => {
    calls.push(init)
    return Response.json({})
  })
  await defaultFetchJson('https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=bagels')
  await defaultFetchJson('https://mastodon.social/api/v1/tags/bagels')
  assert.equal(calls[0].cache, 'no-store')
  assert.equal(calls[0].next, undefined)
  assert.equal(calls[1].cache, undefined)
  assert.equal(calls[1].next?.revalidate, 14400)
})
