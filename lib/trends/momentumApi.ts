import { collectTrends } from './collect'
import { trendWindows } from './dates'
import { momentum } from './momentum'
import type { Observation } from './momentum'
import { forumSignal, momentumReader } from './momentumFeeds'
import { comparisonWindows, holidayReadings, holidayTopics } from './planner'
import { fetchMastodonSeries } from './sources'
import { seriesStat } from './stats'
import { TREND_TOPICS } from './topics'
import type { JsonFetcher, MastodonSignal, SeriesStat } from './types'

type Topic = { article: string; name: string }

async function discussion(topics: Topic[], ends: string[], read: JsonFetcher) {
  const deadline = Date.now() + 6800
  const tasks = ends.flatMap((end, index) => topics.map(topic => () => {
    const query = (topic.article === 'Bagel' || topic.article === 'Croissant' ? topic.article : topic.name).toLowerCase()
    return forumSignal(read, query, end, index === 0 ? 28 : 7, deadline - Date.now())
  }))
  const results: Observation[] = []
  for (let i = 0; i < tasks.length; i += 4) {
    results.push(...await Promise.all(tasks.slice(i, i + 4).map(task => task())))
  }
  return results
}

function reading(article: string, days: number, end: string, pair: SeriesStat | null): Observation {
  return { provider: 'wikipedia', query: article.replace(/_/g, ' '), days, end, pair }
}

function posting(signal: MastodonSignal, end: string): Observation {
  return { provider: 'mastodon', query: '#' + signal.tag, days: 3, end, pair: signal.recent }
}

export async function collectTrendsWithMomentum(now: Date, read = momentumReader(now)) {
  const [feed, threads] = await Promise.all([
    collectTrends({ now, fetchJson: read }),
    discussion(TREND_TOPICS, [trendWindows(now).viewsEnd], read),
  ])
  const rows = feed.rows.map((row, index) => {
    const summarize = (days: number) => momentum([
      reading(row.article, days, feed.viewsEnd, seriesStat(row.views, days)),
      posting(row.bakery.mastodon, feed.socialEnd),
      threads[index],
    ])
    return { ...row, momentum: { 7: summarize(7), 14: summarize(14) } }
  })
  const available = threads.filter(s => s.pair !== null)
  const discussionSource = {
    id: 'hn-threads', role: 'customer' as const, name: 'Hacker News via Algolia',
    status: available.length ? 'ok' as const : 'unavailable' as const,
    sampleSize: available.length, range: `Two 28-day periods through ${feed.viewsEnd} UTC`,
    coverage: `${available.length} of ${rows.length} topic queries returned both periods. Public discussion in a tech forum; not representative of local shoppers.`,
    reason: available.length < rows.length ? 'Capped or incomplete results are excluded.' : null,
  }
  return { ...feed, rows, sources: [...feed.sources, discussionSource] }
}

export async function holidayReport(holiday: Parameters<typeof holidayReadings>[0], now: Date, read = momentumReader(now)) {
  const topics = holidayTopics(holiday)
  const { socialDays, socialStart, socialEnd } = trendWindows(now)
  const [report, threads, tags] = await Promise.all([
    holidayReadings(holiday, now, read),
    discussion(topics, comparisonWindows(holiday, now).map(w => w.end), read),
    Promise.all(topics.map(topic => {
      const tag = TREND_TOPICS.find(t => t.article === topic.article)?.tag ?? topic.article.replace(/_/g, '').toLowerCase()
      return fetchMastodonSeries(read, tag, socialDays, socialStart, socialEnd)
    })),
  ])
  const rows = report.rows.map((row, index) => ({
    ...row,
    momentum: row.values.map((pair, i) => momentum([
      reading(row.article, 7, report.windows[i].end, pair),
      ...(i === 0 ? [posting(tags[index], socialEnd)] : []),
      threads[i * topics.length + index],
    ])),
  }))
  const complete = rows.every(row => row.momentum.every(m => m.sources.every(s => s.now !== null)))
  return { ...report, rows, complete }
}
