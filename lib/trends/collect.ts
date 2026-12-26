import { trendWindows, utcDay } from './dates'
import { defaultFetchJson } from './http'
import { classifyPattern, confidenceForRow } from './pattern'
import { calendarNote, occasionArticle, occasionsAround, seasonalSignalForTopic } from './seasonal'
import { fetchMastodonSeries, fetchOccasionReading, fetchPopularReading, fetchRedditSearch, fetchWeather, fetchWikipediaSeries } from './sources'
import { TREND_TOPICS } from './topics'
import type { JsonFetcher, SourceReport, TrendsPayload } from './types'

export type CollectTrendsOptions = {
  now?: Date
  fetchJson?: JsonFetcher
}

function sourceStatus(okCount: number): 'ok' | 'unavailable' {
  return okCount > 0 ? 'ok' : 'unavailable'
}

export async function collectTrends(options: CollectTrendsOptions = {}): Promise<TrendsPayload> {
  const now = options.now ?? new Date()
  const fetchJson = options.fetchJson ?? defaultFetchJson
  const windows = trendWindows(now)
  const redditStart = utcDay(now, 7)
  const redditEnd = utcDay(now, 0)
  const occasions = occasionsAround(now)

  const redditProbe = await fetchRedditSearch(fetchJson, TREND_TOPICS[0].redditQuery, redditStart, redditEnd)
  const redditBlocked = redditProbe.status === 'unavailable'

  const [topicResults, weather, popularReading, occasionReadings] = await Promise.all([
    Promise.all(TREND_TOPICS.map(async (topic, index) => {
      const [wikipedia, mastodon, reddit] = await Promise.all([
        fetchWikipediaSeries(fetchJson, topic.article, windows.wikiDays, windows.viewsStampStart, windows.viewsStampEnd, windows.viewsStart, windows.viewsEnd),
        fetchMastodonSeries(fetchJson, topic.tag, windows.socialDays, windows.socialStart, windows.socialEnd),
        index === 0
          ? Promise.resolve(redditProbe)
          : redditBlocked
            ? Promise.resolve({
                ...redditProbe,
                query: topic.redditQuery,
                reason: redditProbe.reason ?? 'Reddit public JSON unavailable.',
              })
            : fetchRedditSearch(fetchJson, topic.redditQuery, redditStart, redditEnd),
      ])
      const seasonal = seasonalSignalForTopic(topic, now)
      return {
        name: topic.name,
        article: topic.article,
        tag: topic.tag,
        category: topic.category,
        views: wikipedia.views,
        social: mastodon.uses,
        customer: { wikipedia, reddit, seasonal },
        bakery: { mastodon },
        pattern: classifyPattern({ wikipedia, mastodon, seasonal }),
        confidence: confidenceForRow({ wikipedia, mastodon, reddit, seasonal }),
      }
    })),
    fetchWeather(fetchJson),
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
  const redditOk = topicResults.filter((row) => row.customer.reddit.status === 'ok').length
  const redditReason = topicResults.find((row) => row.customer.reddit.reason)?.customer.reddit.reason ?? null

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
    {
      id: 'reddit-search',
      role: 'customer',
      name: 'Public Reddit search',
      status: sourceStatus(redditOk),
      sampleSize: redditOk ? topicResults.reduce((total, row) => total + row.customer.reddit.sampleSize, 0) : 0,
      range: redditStart + ' to ' + redditEnd,
      coverage: redditOk + ' of ' + topicResults.length + ' topic searches returned a public listing. Sample is recent posts, not all Reddit and not local sales.',
      reason: redditOk ? null : (redditReason ?? 'Reddit public JSON unavailable.'),
    },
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
      id: 'open-meteo',
      role: 'context',
      name: 'Open-Meteo weather',
      status: weather.status,
      sampleSize: weather.days.length,
      range: weather.days.length ? weather.days[0].date + ' to ' + weather.days[weather.days.length - 1].date : null,
      coverage: weather.location.note,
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
  return payload.rows.some((row) => row.views || row.social) || payload.demand.weather.status === 'ok'
    ? 'public, s-maxage=14400, stale-while-revalidate=3600'
    : 'no-store'
}
