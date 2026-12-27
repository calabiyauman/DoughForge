import { trendWindows } from './dates'
import { defaultFetchJson } from './http'
import { classifyPattern, confidenceForRow } from './pattern'
import { calendarNote, occasionArticle, occasionsAround, seasonalSignalForTopic } from './seasonal'
import { collectBluesky, fetchMastodonSeries, fetchOccasionReading, fetchPopularReading, fetchWikipediaSeries } from './sources'
import type { BlueskyStore } from './sources'
import { TREND_TOPICS } from './topics'
import type { BlueskySignal, JsonFetcher, SourceReport, TrendsPayload, WeatherReport } from './types'

export type CollectTrendsOptions = {
  now?: Date
  fetchJson?: JsonFetcher
  blueskyStore?: BlueskyStore
}

function sourceStatus(okCount: number): 'ok' | 'unavailable' {
  return okCount > 0 ? 'ok' : 'unavailable'
}

function blueskyReport(signals: BlueskySignal[]): SourceReport {
  const current = signals.filter((signal) => signal.status === 'ok' && !signal.stale)
  const older = signals.filter((signal) => signal.stale)
  const shown = current.length ? current : older
  const capped = current.filter((signal) => signal.capped).length
  const missing = signals.length - current.length
  return {
    id: 'bluesky-search',
    role: 'customer',
    name: 'Public conversation on Bluesky',
    status: sourceStatus(current.length),
    sampleSize: shown.reduce((total, signal) => total + (signal.posts ?? 0), 0),
    range: shown.length ? shown[0].start + ' to ' + shown[0].end + ' UTC' : null,
    coverage: current.length + ' of ' + signals.length + ' topic searches worked. Each reads up to 100 of the newest English posts from the past 7 days and keeps those that name the product.'
      + (capped ? ' ' + capped + ' had more matches than that, so their counts are samples, not totals.' : '')
      + ' This is public conversation on Bluesky, not customers, local demand or sales.',
    reason: !missing ? null
      : 'Bluesky could not be read for ' + (current.length ? missing + ' of the topics' : 'any topic') + ' just now. '
        + (older.length ? 'The last good reading is shown for ' + older.length + ', with its date.' : 'Those topics show no numbers until it can be read again.'),
  }
}

export async function collectTrends(options: CollectTrendsOptions = {}): Promise<TrendsPayload> {
  const now = options.now ?? new Date()
  const fetchJson = options.fetchJson ?? defaultFetchJson
  const windows = trendWindows(now)
  const occasions = occasionsAround(now)

  // This response is CDN-cacheable. Local conditions live only on the opt-in planner.
  const weather: WeatherReport = {
    status: 'unavailable', source: 'National Weather Service', location: null, days: [], context: null,
    reason: 'Select a US ZIP in Planner for local weather. The shared feed has no location.',
  }
  const discussion = collectBluesky(fetchJson, TREND_TOPICS, now, options.blueskyStore)
  const [topicResults, popularReading, occasionReadings] = await Promise.all([
    Promise.all(TREND_TOPICS.map(async (topic, index) => {
      const [wikipedia, mastodon, bluesky] = await Promise.all([
        fetchWikipediaSeries(fetchJson, topic.article, windows.wikiDays, windows.viewsStampStart, windows.viewsStampEnd, windows.viewsStart, windows.viewsEnd),
        fetchMastodonSeries(fetchJson, topic.tag, windows.socialDays, windows.socialStart, windows.socialEnd),
        discussion.then((signals) => signals[index]),
      ])
      const seasonal = seasonalSignalForTopic(topic, now)
      return {
        name: topic.name,
        article: topic.article,
        tag: topic.tag,
        category: topic.category,
        views: wikipedia.views,
        social: mastodon.uses,
        customer: { wikipedia, bluesky, seasonal },
        bakery: { mastodon },
        pattern: classifyPattern({ wikipedia, mastodon, seasonal }),
        confidence: confidenceForRow({ wikipedia, mastodon, bluesky, seasonal }),
      }
    })),
    fetchPopularReading(fetchJson, now),
    Promise.all(occasions.slice(0, 4).map(async (occasion) => {
      const article = occasionArticle(occasion.id)
      if (!article) return { occasionId: occasion.id, article: null, views: null, status: 'unavailable' as const }
      const reading = await fetchOccasionReading(fetchJson, article, now)
      return { occasionId: occasion.id, article, views: reading.views, status: reading.status }
    })),
  ])

  const wikiOk = topicResults.filter((row) => row.customer.wikipedia.status === 'ok').length
  const mastodonOk = topicResults.filter((row) => row.bakery.mastodon.status === 'ok').length

  const sources: SourceReport[] = [
    {
      id: 'wikipedia-pageviews',
      role: 'customer',
      name: 'English Wikipedia pageviews',
      status: sourceStatus(wikiOk),
      sampleSize: wikiOk ? 28 : 0,
      range: windows.viewsStart + ' to ' + windows.viewsEnd + ' UTC',
      coverage: wikiOk + ' of ' + topicResults.length + ' topics returned a complete 28-day series. Human visits worldwide, not local bakery customers.',
      reason: wikiOk ? null : 'Wikipedia pageviews unavailable for every topic.',
    },
    blueskyReport(topicResults.map((row) => row.customer.bluesky)),
    {
      id: 'wikipedia-popular-reading',
      role: 'customer',
      name: 'Wikipedia top and most-read lists',
      status: popularReading.status,
      sampleSize: popularReading.sampleSize,
      range: popularReading.asOf,
      coverage: 'Scans the daily English Wikipedia popularity lists for bakery and occasion titles. Most bakery products never enter the top 1,000.',
      reason: popularReading.reason,
    },
    {
      id: 'seasonal-calendar',
      role: 'customer',
      name: 'Bakery occasion calendar',
      status: 'ok',
      sampleSize: occasions.length,
      range: 'America/New_York calendar dates',
      coverage: calendarNote(),
      reason: null,
    },
    {
      id: 'mastodon-hashtags',
      role: 'bakery',
      name: 'Mastodon hashtag uses',
      status: sourceStatus(mastodonOk),
      sampleSize: mastodonOk ? 6 : 0,
      range: windows.socialStart + ' to ' + windows.socialEnd + ' UTC',
      coverage: mastodonOk + ' of ' + topicResults.length + ' topics returned six complete days from mastodon.social. This is bakery and enthusiast posting, not customer search.',
      reason: mastodonOk ? null : 'Mastodon hashtag history unavailable for every topic.',
    },
    {
      id: 'local-weather',
      role: 'context',
      name: weather.source,
      status: weather.status,
      sampleSize: weather.days.length,
      range: weather.days.length ? weather.days[0].date + ' to ' + weather.days[weather.days.length - 1].date : null,
      coverage: 'Opt-in US ZIP forecast, not part of shared readings.',
      reason: weather.reason,
    },
    {
      id: 'google-trends',
      role: 'customer',
      name: 'Google Trends',
      status: 'unavailable',
      sampleSize: 0,
      range: null,
      coverage: 'Google Trends has no official public API. DoughForge does not scrape it. Studio still links out to the public Google Trends page.',
      reason: 'Unofficial Google Trends access is blocked or unreliable, so it is not used as a measured source.',
    },
  ]

  return {
    rows: topicResults,
    asOf: now.toISOString(),
    viewsEnd: windows.viewsEnd,
    socialEnd: windows.socialEnd,
    sources,
    demand: {
      occasions: occasions.map((occasion) => {
        const reading = occasionReadings.find((item) => item.occasionId === occasion.id)
        return {
          ...occasion,
          note: reading?.views != null
            ? occasion.note + ' English Wikipedia · ' + reading.article + ' had ' + reading.views.toLocaleString('en-US') + ' views on ' + windows.viewsEnd + ' UTC.'
            : occasion.note,
        }
      }),
      weather,
      popularReading,
    },
    notes: [
      'Customer signals estimate public reading, discussion, and seasonal interest. Bakery signals estimate public posting. Neither is local sales or full internet coverage.',
      'Unavailable sources stay listed with a reason. Missing numbers are not replaced with estimates.',
      'Google Trends is linked for manual review only.',
    ],
  }
}

export function trendsCacheControl(payload: TrendsPayload): string {
  if (!payload.rows.some((row) => row.views || row.social) && payload.demand.weather.status !== 'ok') return 'no-store'
  // Do not hold a temporary Bluesky gap at the edge for the full four hours.
  return payload.rows.some(({ customer: { bluesky } }) => bluesky.stale || bluesky.status !== 'ok')
    ? 'public, s-maxage=300'
    : 'public, s-maxage=14400, stale-while-revalidate=3600'
}
