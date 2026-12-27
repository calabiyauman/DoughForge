import { utcDay, utcStamp } from './dates'
import { asArray, asNumber, asRecord, asString } from './http'
import { allFinite, seriesStat, sum } from './stats'
import { POPULAR_READING_KEYWORDS } from './topics'
import type {
  BlueskyExample,
  BlueskySignal,
  JsonFetcher,
  MastodonSignal,
  PopularReadingMatch,
  PopularReadingReport,
  TrendTopic,
  WikipediaSignal,
} from './types'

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
      if (timestamp && views != null && Number.isSafeInteger(views) && views >= 0) byDay.set(timestamp.slice(0, 8), views)
    }
    const views = stamps.map((stamp) => byDay.get(stamp))
    if (!allFinite(views)) return unavailableWikipedia(article, start, end, `Wikipedia pageviews did not return a complete ${stamps.length}-day series.`)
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
      const dayValue = asNumber(row?.day) ?? Number(asString(row?.day))
      const raw = row?.uses
      const uses = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : asNumber(raw)
      if (Number.isSafeInteger(dayValue) && uses !== null && Number.isSafeInteger(uses) && uses >= 0) {
        const date = new Date(dayValue * 1000).toISOString().slice(0, 10)
        if (byDay.has(date)) return unavailableMastodon(tag, start, end, 'Duplicate hashtag history day.')
        byDay.set(date, uses)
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

const BLUESKY_SEARCH = 'https://api.bsky.app/xrpc/app.bsky.feed.searchPosts'
const BLUESKY_SOURCE = 'Public Bluesky post search, last 7 days'
const BLUESKY_LIMIT = 100
const BLUESKY_CONCURRENCY = 3
const BLUESKY_BUDGET_MS = 6500
const HOUR = 3_600_000
const BLUESKY_WINDOW = 4 * HOUR
const BLUESKY_RETRY = HOUR / 12
const BLUESKY_PAUSE = HOUR / 4
const BLUESKY_KEEP = 72 * HOUR
const ADEQUATE_POSTS = 20
const ADEQUATE_AUTHORS = 10

const ADULT_TEXT = /\b(?:nsfw|porn\w*|onlyfans|smut|hentai|nudes?|cock|xxx)\b|\b18\+/i
const COARSE_TEXT = /\b(?:\w*fuck\w*|\w*shit\w*|bitch\w*|ass|asshole|dick|pussy|tits|cum|nigg\w*|fag\w*|retard\w*|rap(?:e|ist)|kill\w*)\b/i
// Links shown to bakers should be about making or eating the product, not a
// passing mention in a popular post. Counts do not use this narrower check.
const FOOD_TEXT = /\b(?:bak(?:e[ds]?|ing|ery|er)|homemade|made|making|recipes?|oven|dough|frost(?:ed|ing)|icing|batch|loaf|loaves|dessert|breakfast|delicious|tast(?:e|y|ed|ing)|flavou?rs?|eat(?:ing)?|ate)\b/i

export type BlueskyStore = {
  readings: Map<string, { since: string; signal: BlueskySignal }>
  retryAt: Map<string, number>
  pausedUntil: number
  running: Promise<BlueskySignal[]> | null
}

export function createBlueskyStore(): BlueskyStore {
  return { readings: new Map(), retryAt: new Map(), pausedUntil: 0, running: null }
}

const sharedBlueskyStore = createBlueskyStore()

function cleanText(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function excerptOf(text: string): string {
  const characters = Array.from(cleanText(text.replace(/https?:\/\/\S+/gi, '')))
  return characters.length > 140 ? characters.slice(0, 139).join('').trimEnd() + '…' : characters.join('')
}

// Includes "!no-unauthenticated", the author's request not to be shown to
// logged-out readers, as well as adult, spam and other moderation labels.
function isLabelled(post: Record<string, unknown>, record: Record<string, unknown>): boolean {
  const lists = [post.labels, asRecord(post.author)?.labels, asRecord(record.labels)?.values]
  return lists.some((list) => (asArray(list) ?? []).some((label) => asRecord(label)?.neg !== true))
}

function postUrl(uri: string, did: string): string | null {
  if (!/^did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]{1,253})$/i.test(did)) return null
  const prefix = 'at://' + did + '/app.bsky.feed.post/'
  const key = uri.startsWith(prefix) ? uri.slice(prefix.length) : ''
  return /^[A-Za-z0-9_-]{1,64}$/.test(key) ? 'https://bsky.app/profile/' + did + '/post/' + key : null
}

function countOf(value: unknown): number {
  const count = asNumber(value)
  return count !== null && Number.isSafeInteger(count) && count >= 0 ? count : 0
}

function unavailableBluesky(topic: TrendTopic, since: string, now: Date): BlueskySignal {
  return {
    status: 'unavailable',
    source: BLUESKY_SOURCE,
    query: topic.discussionQuery,
    posts: null,
    authors: null,
    likeSum: null,
    replySum: null,
    returned: 0,
    capped: false,
    adequate: false,
    start: since.slice(0, 10),
    end: utcDay(now, 0),
    coversFrom: null,
    checkedAt: null,
    stale: false,
    examples: [],
    reason: 'Bluesky conversation could not be read for this topic just now. No numbers have been filled in.',
  }
}

/** Throws when the request fails or the reply is not a usable post listing. */
export async function fetchBlueskySearch(
  fetchJson: JsonFetcher,
  topic: TrendTopic,
  since: string,
  now: Date,
  timeoutMs = 3000,
): Promise<BlueskySignal> {
  const params = new URLSearchParams({ q: topic.discussionQuery, sort: 'latest', since, lang: 'en', limit: String(BLUESKY_LIMIT) })
  const payload = asRecord(await fetchJson(BLUESKY_SEARCH + '?' + params, timeoutMs))
  const listing = asArray(payload?.posts)
  if (!listing) throw new Error('Unexpected Bluesky reply')

  const seen = new Set<string>()
  const authors = new Set<string>()
  const candidates: Array<BlueskyExample & { isReply: boolean }> = []
  let readable = 0
  let posts = 0
  let likeSum = 0
  let replySum = 0
  let oldest = Infinity
  for (const item of listing) {
    const post = asRecord(item)
    const record = asRecord(post?.record)
    const did = asString(asRecord(post?.author)?.did)
    const uri = asString(post?.uri)
    const text = asString(record?.text)
    const created = Date.parse(asString(record?.createdAt) ?? '')
    if (!post || !record || !did || !uri || text === null || !Number.isFinite(created)) continue
    readable += 1
    // Post dates are supplied by the author's app, so drop impossible ones.
    if (created < Date.parse(since) || created > now.getTime() + HOUR) continue
    oldest = Math.min(oldest, created)
    const plain = cleanText(text)
    if (!topic.mention.test(plain) || topic.notAbout?.test(plain) || ADULT_TEXT.test(plain) || isLabelled(post, record)) continue
    const fingerprint = did + ' ' + plain.toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (seen.has(fingerprint)) continue
    seen.add(fingerprint)
    const likes = countOf(post.likeCount)
    const replies = countOf(post.replyCount)
    authors.add(did)
    posts += 1
    likeSum += likes
    replySum += replies
    const url = postUrl(uri, did)
    if (url && FOOD_TEXT.test(plain) && !COARSE_TEXT.test(plain)) {
      candidates.push({ excerpt: excerptOf(text), date: new Date(created).toISOString().slice(0, 10), likes, replies, url, isReply: record.reply != null })
    }
  }
  if (listing.length && !readable) throw new Error('Unexpected Bluesky reply')

  return {
    status: 'ok',
    source: BLUESKY_SOURCE,
    query: topic.discussionQuery,
    posts,
    authors: authors.size,
    likeSum,
    replySum,
    returned: listing.length,
    capped: listing.length >= BLUESKY_LIMIT || Boolean(asString(payload?.cursor)),
    adequate: posts >= ADEQUATE_POSTS && authors.size >= ADEQUATE_AUTHORS,
    start: since.slice(0, 10),
    end: utcDay(now, 0),
    coversFrom: Number.isFinite(oldest) ? new Date(oldest).toISOString().slice(0, 10) : null,
    checkedAt: now.toISOString(),
    stale: false,
    examples: candidates
      .sort((a, b) => Number(a.isReply) - Number(b.isReply) || (b.likes + b.replies) - (a.likes + a.replies))
      .slice(0, 3)
      .map(({ isReply: _isReply, ...example }) => example),
    reason: posts ? null : 'No matching public posts were found in this sample.',
  }
}

/**
 * One reading per topic. A failed topic does not affect the others; only a
 * refusal (403 or 429) stops further requests. The start time moves in
 * four-hour steps so repeat visits reuse the reading held in memory.
 */
export function collectBluesky(
  fetchJson: JsonFetcher,
  topics: TrendTopic[],
  now: Date,
  store: BlueskyStore = sharedBlueskyStore,
): Promise<BlueskySignal[]> {
  if (store.running) return store.running
  const time = now.getTime()
  const since = new Date(Math.floor(time / BLUESKY_WINDOW) * BLUESKY_WINDOW - 7 * 24 * HOUR).toISOString()
  const deadline = Date.now() + BLUESKY_BUDGET_MS

  const read = async (topic: TrendTopic): Promise<BlueskySignal> => {
    const key = topic.discussionQuery
    const saved = store.readings.get(key)
    if (saved?.since === since) return saved.signal
    const remaining = deadline - Date.now()
    if (time >= store.pausedUntil && time >= (store.retryAt.get(key) ?? 0) && remaining > 0) {
      try {
        const signal = await fetchBlueskySearch(fetchJson, topic, since, now, Math.min(3000, remaining))
        store.readings.set(key, { since, signal })
        store.retryAt.delete(key)
        return signal
      } catch (error) {
        store.retryAt.set(key, time + BLUESKY_RETRY)
        if (error instanceof Error && /^(?:403|429)$/.test(error.message)) store.pausedUntil = time + BLUESKY_PAUSE
      }
    }
    if (!saved || time - Date.parse(saved.signal.checkedAt ?? '') > BLUESKY_KEEP) {
      store.readings.delete(key)
      return unavailableBluesky(topic, since, now)
    }
    // Keep only counts from an older reading, never its post text or links.
    const signal: BlueskySignal = {
      ...saved.signal,
      stale: true,
      adequate: false,
      examples: [],
      reason: 'Bluesky could not be read just now, so this is the last good reading, from ' + saved.signal.end + '.',
    }
    store.readings.set(key, { since: saved.since, signal })
    return signal
  }

  const results: BlueskySignal[] = new Array(topics.length)
  let next = 0
  const worker = async () => {
    while (next < topics.length) {
      const index = next++
      results[index] = await read(topics[index])
    }
  }
  store.running = Promise.all(Array.from({ length: BLUESKY_CONCURRENCY }, worker))
    .then(() => results)
    .finally(() => { store.running = null })
  return store.running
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
