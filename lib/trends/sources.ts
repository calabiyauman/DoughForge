import { utcDay, utcStamp } from './dates'
import { asArray, asNumber, asRecord, asString } from './http'
import { allFinite, seriesStat, sum } from './stats'
import { POPULAR_READING_KEYWORDS } from './topics'
import type {
  JsonFetcher,
  MastodonSignal,
  PopularReadingMatch,
  PopularReadingReport,
  RedditSignal,
  WeatherDay,
  WeatherReport,
  WikipediaSignal,
} from './types'

export const DEFAULT_WEATHER_LOCATION = {
  name: 'Johnsonburg, Pennsylvania',
  region: 'US-PA',
  latitude: 41.4856,
  longitude: -78.6775,
  timezone: 'America/New_York',
  note: 'Default demonstration point for the Kay & Rose pilot area. This is not read from a signed-in bakery profile and is not a live Kay & Rose data feed.',
}

function unavailableWikipedia(article: string, start: string, end: string, reason: string): WikipediaSignal {
  return {
    status: 'unavailable',
    source: 'English Wikipedia pageviews, human traffic, worldwide',
    article,
    views: null,
    start,
    end,
    sampleSize: 0,
    totalViews: null,
    recent: seriesStat(null, 7),
    reason,
  }
}

export async function fetchWikipediaSeries(
  fetchJson: JsonFetcher,
  article: string,
  stamps: string[],
  stampStart: string,
  stampEnd: string,
  start: string,
  end: string,
): Promise<WikipediaSignal> {
  try {
    const payload = asRecord(await fetchJson(
      'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/' +
        encodeURIComponent(article) +
        '/daily/' +
        stampStart +
        '/' +
        stampEnd,
    ))
    const items = asArray(payload?.items) ?? []
    const byDay = new Map<string, number>()
    for (const item of items) {
      const row = asRecord(item)
      const timestamp = asString(row?.timestamp)
      const views = asNumber(row?.views)
      if (timestamp && views != null) byDay.set(timestamp.slice(0, 8), views)
    }
    const views = stamps.map((stamp) => byDay.get(stamp))
    if (!allFinite(views)) return unavailableWikipedia(article, start, end, 'Wikipedia pageviews did not return a complete 28-day series.')
    return {
      status: 'ok',
      source: 'English Wikipedia pageviews, human traffic, worldwide',
      article,
      views,
      start,
      end,
      sampleSize: views.length,
      totalViews: sum(views),
      recent: seriesStat(views, 7),
      reason: null,
    }
  } catch (error) {
    return unavailableWikipedia(article, start, end, 'Wikipedia pageviews unavailable' + statusSuffix(error) + '.')
  }
}

function unavailableMastodon(tag: string, start: string, end: string, reason: string): MastodonSignal {
  return {
    status: 'unavailable',
    source: 'mastodon.social public hashtag history',
    tag,
    uses: null,
    start,
    end,
    sampleSize: 0,
    totalUses: null,
    recent: seriesStat(null, 3),
    reason,
  }
}

export async function fetchMastodonSeries(
  fetchJson: JsonFetcher,
  tag: string,
  days: string[],
  start: string,
  end: string,
): Promise<MastodonSignal> {
  try {
    const payload = asRecord(await fetchJson('https://mastodon.social/api/v1/tags/' + encodeURIComponent(tag)))
    const history = asArray(payload?.history) ?? []
    const byDay = new Map<string, number>()
    for (const item of history) {
      const row = asRecord(item)
      const dayValue = asNumber(row?.day) ?? Number(asString(row?.day) ?? '')
      const uses = asNumber(row?.uses) ?? Number(asString(row?.uses) ?? '')
      if (Number.isFinite(dayValue) && Number.isFinite(uses)) {
        byDay.set(new Date(dayValue * 1000).toISOString().slice(0, 10), uses)
      }
    }
    const uses = days.map((day) => byDay.get(day))
    if (!allFinite(uses)) return unavailableMastodon(tag, start, end, 'Mastodon hashtag history did not return six complete days.')
    return {
      status: 'ok',
      source: 'mastodon.social public hashtag history',
      tag,
      uses,
      start,
      end,
      sampleSize: uses.length,
      totalUses: sum(uses),
      recent: seriesStat(uses, 3),
      reason: null,
    }
  } catch (error) {
    return unavailableMastodon(tag, start, end, 'Mastodon hashtag history unavailable' + statusSuffix(error) + '.')
  }
}

function unavailableReddit(query: string, start: string, end: string, reason: string): RedditSignal {
  return {
    status: 'unavailable',
    source: 'Public Reddit search JSON, last 7 days',
    query,
    posts: null,
    scoreSum: null,
    commentSum: null,
    sampleSize: 0,
    start,
    end,
    examples: [],
    reason,
  }
}

export async function fetchRedditSearch(
  fetchJson: JsonFetcher,
  query: string,
  start: string,
  end: string,
): Promise<RedditSignal> {
  try {
    const payload = asRecord(await fetchJson(
      'https://www.reddit.com/search.json?q=' + encodeURIComponent(query) + '&sort=new&t=week&limit=25&type=link',
      2800,
    ))
    const listing = asRecord(payload?.data)
    const children = asArray(listing?.children)
    if (!children) return unavailableReddit(query, start, end, 'Reddit search JSON did not return a public listing.')
    const examples: RedditSignal['examples'] = []
    let scoreSum = 0
    let commentSum = 0
    let posts = 0
    for (const child of children) {
      const data = asRecord(asRecord(child)?.data)
      if (!data || data.over_18 === true) continue
      const title = asString(data.title)
      const permalink = asString(data.permalink)
      const subreddit = asString(data.subreddit) ?? ''
      const score = asNumber(data.score) ?? 0
      const comments = asNumber(data.num_comments) ?? 0
      if (!title || !permalink) continue
      posts += 1
      scoreSum += score
      commentSum += comments
      if (examples.length < 3) {
        examples.push({
          title,
          subreddit,
          score,
          comments,
          url: permalink.startsWith('http') ? permalink : 'https://www.reddit.com' + permalink,
        })
      }
    }
    return {
      status: 'ok',
      source: 'Public Reddit search JSON, last 7 days',
      query,
      posts,
      scoreSum,
      commentSum,
      sampleSize: posts,
      start,
      end,
      examples,
      reason: children.length ? null : 'Reddit search returned no public posts in this 7-day sample.',
    }
  } catch (error) {
    return unavailableReddit(query, start, end, 'Reddit public JSON unavailable' + statusSuffix(error) + '.')
  }
}

function weatherSummary(code: number | null): string {
  if (code == null) return 'Unknown'
  if (code === 0) return 'Clear'
  if (code <= 3) return 'Cloudy'
  if (code <= 48) return 'Fog'
  if (code <= 67) return 'Rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Rain showers'
  if (code <= 86) return 'Snow showers'
  return 'Stormy'
}

export async function fetchWeather(fetchJson: JsonFetcher): Promise<WeatherReport> {
  const location = DEFAULT_WEATHER_LOCATION
  try {
    const payload = asRecord(await fetchJson(
      'https://api.open-meteo.com/v1/forecast?latitude=' +
        location.latitude +
        '&longitude=' +
        location.longitude +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,weather_code&timezone=' +
        encodeURIComponent(location.timezone) +
        '&forecast_days=7',
      5000,
    ))
    const daily = asRecord(payload?.daily)
    const dates = asArray(daily?.time) ?? []
    const maxes = asArray(daily?.temperature_2m_max) ?? []
    const mins = asArray(daily?.temperature_2m_min) ?? []
    const precip = asArray(daily?.precipitation_sum) ?? []
    const snow = asArray(daily?.snowfall_sum) ?? []
    const codes = asArray(daily?.weather_code) ?? []
    const days: WeatherDay[] = dates.map((value, index) => {
      const weatherCode = asNumber(codes[index])
      return {
        date: asString(value) ?? '',
        tempMaxC: asNumber(maxes[index]),
        tempMinC: asNumber(mins[index]),
        precipitationMm: asNumber(precip[index]),
        snowfallCm: asNumber(snow[index]),
        weatherCode,
        summary: weatherSummary(weatherCode),
      }
    }).filter((day) => day.date)
    if (!days.length) {
      return { status: 'unavailable', source: 'Open-Meteo forecast', location, days: [], context: null, reason: 'Open-Meteo returned no daily forecast rows.' }
    }
    const cold = days.some((day) => (day.tempMinC ?? 99) <= 2 || (day.snowfallCm ?? 0) > 0)
    const wet = days.some((day) => (day.precipitationMm ?? 0) >= 4)
    const context = cold
      ? 'Cold or wintry weather is in the 7-day forecast for this demonstration point. That can coincide with comfort baking and holiday pickup, but it is not a sales forecast.'
      : wet
        ? 'Wet days appear in the 7-day forecast for this demonstration point. Pickup details may matter more than walk-in assumptions. This is not a sales forecast.'
        : 'The 7-day forecast for this demonstration point is included as local context only. It is not a sales forecast.'
    return { status: 'ok', source: 'Open-Meteo forecast, no API key', location, days, context, reason: null }
  } catch (error) {
    return {
      status: 'unavailable',
      source: 'Open-Meteo forecast, no API key',
      location,
      days: [],
      context: null,
      reason: 'Open-Meteo forecast unavailable' + statusSuffix(error) + '.',
    }
  }
}

function matchesKeyword(article: string): boolean {
  const haystack = article.split('_').join(' ').toLowerCase()
  return POPULAR_READING_KEYWORDS.some((keyword) => {
    if (keyword.length <= 3) return new RegExp('(?:^|[^a-z])' + keyword + '(?:$|[^a-z])').test(haystack)
    return haystack.includes(keyword)
  })
}

export async function fetchPopularReading(fetchJson: JsonFetcher, now: Date): Promise<PopularReadingReport> {
  const asOf = utcDay(now, 2)
  const [year, month, day] = asOf.split('-')
  const matches: PopularReadingMatch[] = []
  const reasons: string[] = []
  let sampleSize = 0
  let topOk = false
  let mostOk = false

  try {
    const payload = asRecord(await fetchJson(
      'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/' + year + '/' + month + '/' + day,
      6000,
    ))
    const items = asArray(payload?.items) ?? []
    const articles = asArray(asRecord(items[0])?.articles) ?? []
    sampleSize += articles.length
    topOk = articles.length > 0
    for (const item of articles) {
      const row = asRecord(item)
      const article = asString(row?.article)
      if (!article || article === 'Main_Page' || !matchesKeyword(article)) continue
      matches.push({
        article,
        title: article.split('_').join(' '),
        views: asNumber(row?.views),
        rank: asNumber(row?.rank),
        list: 'wikipedia-top',
      })
    }
  } catch (error) {
    reasons.push('Wikipedia top pageviews unavailable' + statusSuffix(error) + '.')
  }

  try {
    const payload = asRecord(await fetchJson('https://en.wikipedia.org/api/rest_v1/feed/featured/' + year + '/' + month + '/' + day, 5000))
    const mostread = asRecord(payload?.mostread)
    const articles = asArray(mostread?.articles) ?? []
    sampleSize += articles.length
    mostOk = articles.length > 0
    for (const item of articles) {
      const row = asRecord(item)
      const article = asString(row?.normalizedtitle) ?? asString(row?.title)
      if (!article || !matchesKeyword(article)) continue
      if (matches.some((match) => match.article.split(' ').join('_') === article.split(' ').join('_'))) continue
      matches.push({
        article,
        title: article.split('_').join(' '),
        views: asNumber(row?.views),
        rank: asNumber(row?.rank),
        list: 'wikipedia-mostread',
      })
    }
  } catch (error) {
    reasons.push('Wikipedia most-read feed unavailable' + statusSuffix(error) + '.')
  }

  if (!topOk && !mostOk) {
    return {
      status: 'unavailable',
      source: 'English Wikipedia top pageviews and most-read feed',
      asOf,
      sampleSize: 0,
      matches: [],
      reason: reasons.join(' ') || 'Wikipedia popularity lists unavailable.',
    }
  }

  return {
    status: 'ok',
    source: 'English Wikipedia top pageviews and most-read feed',
    asOf,
    sampleSize,
    matches: matches.sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 12),
    reason: matches.length ? (reasons.join(' ') || null) : 'No bakery or occasion titles appeared in this popularity sample.',
  }
}

export async function fetchOccasionReading(
  fetchJson: JsonFetcher,
  article: string,
  now: Date,
): Promise<{ article: string; views: number | null; status: 'ok' | 'unavailable' }> {
  const stamp = utcStamp(now, 2)
  try {
    const payload = asRecord(await fetchJson(
      'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/' +
        encodeURIComponent(article) +
        '/daily/' +
        stamp +
        '/' +
        stamp,
    ))
    const items = asArray(payload?.items) ?? []
    const views = asNumber(asRecord(items[0])?.views)
    return { article, views, status: views == null ? 'unavailable' : 'ok' }
  } catch {
    return { article, views: null, status: 'unavailable' }
  }
}

function statusSuffix(error: unknown): string {
  return error instanceof Error && error.message ? ' (' + error.message + ')' : ''
}
