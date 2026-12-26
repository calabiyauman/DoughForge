import assert from 'node:assert/strict'
import test from 'node:test'
import { collectTrends } from '../lib/trends/collect'
import { classifyPattern, confidenceForRow } from '../lib/trends/pattern'
import { easterSunday, occasionsAround, seasonalSignalForTopic } from '../lib/trends/seasonal'
import { TREND_TOPICS } from '../lib/trends/topics'
import type { JsonFetcher, MastodonSignal, RedditSignal, SeasonalSignal, WikipediaSignal } from '../lib/trends/types'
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

function redditSignal(status: 'ok' | 'unavailable'): RedditSignal {
  return {
    status,
    source: 'Public Reddit search JSON, last 7 days',
    query: 'gingerbread',
    posts: status === 'ok' ? 4 : null,
    scoreSum: status === 'ok' ? 20 : null,
    commentSum: status === 'ok' ? 8 : null,
    sampleSize: status === 'ok' ? 4 : 0,
    start: '2026-12-18',
    end: '2026-12-25',
    examples: [],
    reason: status === 'ok' ? null : 'Reddit public JSON unavailable (403).',
  }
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
    reddit: redditSignal('unavailable'),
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
    if (url.includes('reddit.com')) throw new Error('403')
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
    if (url.includes('open-meteo.com')) {
      return {
        daily: {
          time: ['2026-12-25', '2026-12-26'],
          temperature_2m_max: [-0.7, 4.3],
          temperature_2m_min: [-2.4, -0.7],
          precipitation_sum: [0, 0],
          snowfall_sum: [0, 0],
          weather_code: [3, 3],
        },
      }
    }
    throw new Error('404')
  }

  const payload = await collectTrends({ now: NOW, fetchJson })
  assert.equal(payload.rows.length, 12)
  const gingerbread = payload.rows.find((row) => row.name === 'Gingerbread')
  const sourdough = payload.rows.find((row) => row.name === 'Sourdough')
  assert.ok(gingerbread)
  assert.ok(sourdough)
  assert.equal(gingerbread.views?.length, 28)
  assert.equal(gingerbread.social?.length, 6)
  assert.equal(gingerbread.customer.wikipedia.status, 'ok')
  assert.equal(gingerbread.bakery.mastodon.status, 'ok')
  assert.equal(gingerbread.customer.reddit.status, 'unavailable')
  assert.match(gingerbread.customer.reddit.reason ?? '', /unavailable/)
  assert.equal(sourdough.views, null)
  assert.equal(sourdough.customer.wikipedia.status, 'unavailable')
  assert.equal(payload.demand.weather.status, 'ok')
  assert.equal(payload.demand.weather.location.name, 'Johnsonburg, Pennsylvania')
  assert.equal(payload.demand.popularReading.status, 'ok')
  assert.ok(payload.demand.popularReading.matches.some((match) => match.article === 'Christmas'))
  assert.equal(payload.demand.popularReading.matches.some((match) => /spielberg|brosnan/i.test(match.article)), false)
  assert.ok(payload.sources.some((source) => source.id === 'google-trends' && source.status === 'unavailable'))
  assert.ok(payload.sources.some((source) => source.role === 'customer'))
  assert.ok(payload.sources.some((source) => source.role === 'bakery'))
  assert.equal(payload.viewsEnd, '2026-12-23')
  assert.equal(payload.socialEnd, '2026-12-24')
})
