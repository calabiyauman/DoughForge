import { addCalendarDays, trendWindows } from './dates'
import { asArray, asRecord, defaultFetchJson, TRENDS_USER_AGENT } from './http'
import type { Observation } from './momentum'
import type { JsonFetcher } from './types'

const forum = 'hn.algolia.com'
const mastodon = 'mastodon.social'
const wiki = 'wikimedia.org'
const minute = 60_000

async function smallJson(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) throw Error('Empty response')
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > 32_768) {
      await reader.cancel()
      throw Error('Oversized response')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}

// Only fixed catalog queries reach these caches, never a user or location string.
// Share identical lookups between Radar and Planner within a warm instance.
export function createMomentumReader(request = fetch, clock = Date.now) {
  const cache = new Map<string, { expires: number; result: Promise<unknown> }>()
  const budgets = new Map<string, { starts: number[]; paused: number; active: number }>()

  return (now: Date): JsonFetcher => {
    const windows = trendWindows(now)
    return async (url, timeout = 3200) => {
      const host = new URL(url).hostname
      const wikiSeries = host === wiki && url.includes('/per-article/') && !/\/daily\/(\d{8})\/\1$/.test(url)
      if (host !== forum && host !== mastodon && !wikiSeries) {
        return defaultFetchJson(url, timeout)
      }
      // The planner consumes the last 14 days of the same current Radar series.
      if (wikiSeries && url.endsWith('/' + windows.viewsStampEnd)) {
        url = url.replace(/\/daily\/\d{8}\//, `/daily/${windows.viewsStampStart}/`)
      }
      const key = host === mastodon ? windows.socialEnd + url : url
      const time = clock()
      for (const [k, entry] of Array.from(cache)) if (entry.expires <= time) cache.delete(k)
      const hit = cache.get(key)
      if (hit) return hit.result
      const budget = budgets.get(host) ?? { starts: [], paused: 0, active: 0 }
      budgets.set(host, budget)
      budget.starts = budget.starts.filter(t => t > time - minute)
      if (budget.paused > time || budget.starts.length >= (host === mastodon ? 24 : 60)
          || budget.active >= 12 || cache.size >= 320) throw Error('Limited')
      budget.active++
      budget.starts.push(time)
      const result = request(url, {
        headers: { 'User-Agent': TRENDS_USER_AGENT, Accept: 'application/json' },
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(Math.min(timeout, 3200)),
      }).then(async response => {
        if (!response.ok) {
          if (response.status === 429 || response.status === 403) {
            const retry = response.headers.get('retry-after') || ''
            const until = /^\d+$/.test(retry) ? clock() + Number(retry) * 1000 : Date.parse(retry)
            budget.paused = Math.max(budget.paused, clock() + minute, until || clock() + 5 * minute)
          }
          await response.body?.cancel()
          throw Error(String(response.status))
        }
        return smallJson(response)
      }).catch(error => {
        const entry = cache.get(key)
        if (entry) entry.expires = clock() + minute
        throw error
      }).finally(() => { budget.active-- })
      cache.set(key, { expires: time + 4 * 60 * minute, result })
      return result
    }
  }
}

export const momentumReader = createMomentumReader()

// The public HN index covers a niche audience. Count threads, not comments, so
// a viral thread cannot manufacture a trend. Do not request text or identities.
export async function forumSignal(
  read: JsonFetcher, query: string, end: string, days: number, timeout: number,
): Promise<Observation> {
  const source = { provider: 'hn' as const, query, days, end }
  const before = Date.parse(addCalendarDays(end, 1)) / 1000
  const middle = before - days * 86400
  const start = middle - days * 86400
  const params = new URLSearchParams({
    query, tags: 'comment', numericFilters: `created_at_i>=${start},created_at_i<${before}`,
    hitsPerPage: '100', attributesToRetrieve: 'created_at_i,story_id', attributesToHighlight: 'none',
    restrictSearchableAttributes: 'comment_text', typoTolerance: 'false', queryType: 'prefixNone',
  })
  try {
    if (timeout <= 0) throw Error()
    const payload = asRecord(await read(`https://${forum}/api/v1/search_by_date?${params}`, Math.min(2300, timeout)))
    const hits = asArray(payload?.hits)
    if (!hits || hits.length !== payload?.nbHits || hits.length >= 100 || Number(payload?.nbPages) > 1) {
      return { ...source, pair: null, reason: 'Incomplete or capped results' }
    }
    const now = new Set<number>()
    const last = new Set<number>()
    for (const item of hits) {
      const hit = asRecord(item)
      const at = hit?.created_at_i
      const thread = hit?.story_id
      if (typeof at !== 'number' || !Number.isSafeInteger(at) || at < start || at >= before ||
          typeof thread !== 'number' || !Number.isSafeInteger(thread) || thread <= 0) throw Error()
      const period = at >= middle ? now : last
      period.add(thread)
    }
    return { ...source, pair: { now: now.size, last: last.size } }
  } catch {
    return { ...source, pair: null, reason: 'Discussion index unavailable' }
  }
}
