import { library } from './videoLibrary'
import { asArray, asRecord } from './http'
import { judgeVideo, videoSeconds, videoWords } from './videoRelevance'

const topics = library.map(({name,category})=>({name,category}))
export const options = {
  topics,
  countries: { US: 'United States', CA: 'Canada', GB: 'United Kingdom', AU: 'Australia',
    IN: 'India', MX: 'Mexico', FR: 'France', DE: 'Germany', JP: 'Japan', BR: 'Brazil' },
  days: [1, 3, 7, 30, 90],
  orders: { relevance: 'Most relevant', viewCount: 'Most viewed', date: 'Newest' },
}

type Order = keyof typeof options.orders

export function parseVideoQuery(params: URLSearchParams) {
  const category = params.get('category') ?? ''
  const topic = params.get('topic') ?? ''
  const country = params.get('country') ?? 'US'
  const days = params.get('days') ?? '7'
  const order = params.get('order') ?? 'relevance'
  const fields = ['category', 'topic', 'country', 'days', 'order']
  if (Array.from(params.keys()).some(k => !fields.includes(k) || params.getAll(k).length !== 1)
      || !Object.keys(options.countries).includes(country)
      || !Object.keys(options.orders).includes(order)
      || !options.days.some(n => String(n) === days)
      || (category && !topics.some(t => t.category === category))
      || (topic && !topics.some(t => t.name === topic && (!category || t.category === category)))) return null
  return { category, topic, country, days: Number(days), order: order as Order }
}

type Query = NonNullable<ReturnType<typeof parseVideoQuery>>
type Video = {
  id: string
  title: string
  channel: string
  published: string
  views: string | null
  likes: string | null
  comments: string | null
}
// leftOut: how many YouTube returned that didn't look like baking.
type Result = { status: 'ok' | 'unconfigured' | 'limited' | 'unavailable'; videos: Video[]; leftOut: number; checkedAt: string }
type RequestVideoData = (endpoint: string, params: URLSearchParams) => Promise<unknown>
const unavailable = (status: Result['status']): Result => ({ status, videos: [], leftOut: 0, checkedAt: '' })
const count = (n: unknown) => typeof n === 'string' && /^\d+$/.test(n) ? n : null

// A search costs the same for 50 videos as for one, so ask for plenty and show the good ones.
const ASK = 50
const SHOW = 24
const HOWTO_AND_STYLE = '26'

// By the numbers on the page. YouTube's own order can be out of step with the counts it returns.
function inOrder(videos: Video[], order: Order): Video[] {
  switch (order) {
    case 'viewCount': return [...videos].sort((a, b) => Number(b.views ?? -1) - Number(a.views ?? -1))
    case 'date': return [...videos].sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    case 'relevance': return videos
    default: {
      const exhaustive: never = order
      return exhaustive
    }
  }
}

export async function findVideos(query: Query, request: RequestVideoData, now: Date): Promise<Result> {
  const after = new Date(now.getTime() - query.days * 86400000)
  const search = asRecord(await request('search', new URLSearchParams({
    part: 'snippet', type: 'video', safeSearch: 'strict', maxResults: String(ASK), videoCategoryId: HOWTO_AND_STYLE, relevanceLanguage: 'en',
    q: videoWords(query) + ' recipe|tutorial -prank -mukbang',
    regionCode: query.country, publishedAfter: after.toISOString(), publishedBefore: now.toISOString(),
    order: query.order, fields: 'items(id/videoId)',
  })))
  const items = asArray(search?.items)
  if (!items) throw Error('Missing YouTube results')
  const ids = new Set<string>()
  for (const item of items) {
    const id = asRecord(asRecord(item)?.id)?.videoId
    if (typeof id === 'string' && /^[\w-]{11}$/.test(id)) ids.add(id)
    if (ids.size === ASK) break
  }
  const checkedAt = now.toISOString()
  if (!ids.size) return { status: 'ok', videos: [], leftOut: 0, checkedAt }
  const detail = asRecord(await request('videos', new URLSearchParams({
    part: 'snippet,statistics,contentDetails', id: Array.from(ids).join(','),
    fields: 'items(id,snippet(title,channelTitle,publishedAt,description,tags,categoryId),statistics(viewCount,likeCount,commentCount),contentDetails(duration))',
  })))
  const rows = asArray(detail?.items)
  if (!rows) throw Error('Missing video details')
  const byId = new Map<string, Video>()
  let leftOut = 0
  for (const row of rows) {
    const entry = asRecord(row)
    const id = entry?.id
    const snippet = asRecord(entry?.snippet)
    const stats = asRecord(entry?.statistics)
    const published = snippet?.publishedAt
    if (typeof id !== 'string' || !ids.has(id) || typeof snippet?.title !== 'string'
        || typeof snippet.channelTitle !== 'string' || typeof published !== 'string'
        || !(Date.parse(published) >= after.getTime() && Date.parse(published) <= now.getTime())) continue
    const { keep } = judgeVideo({
      title: snippet.title, description: typeof snippet.description === 'string' ? snippet.description : '',
      tags: (asArray(snippet.tags) ?? []).filter((tag): tag is string => typeof tag === 'string'),
      categoryId: typeof snippet.categoryId === 'string' ? snippet.categoryId : '',
      seconds: videoSeconds(asRecord(entry?.contentDetails)?.duration),
    })
    if (!keep) {
      leftOut++
      continue
    }
    byId.set(id, { id, title: snippet.title, channel: snippet.channelTitle, published,
      views: count(stats?.viewCount), likes: count(stats?.likeCount), comments: count(stats?.commentCount) })
  }
  const videos = Array.from(ids).flatMap((id) => byId.get(id) ?? [])
  return { status: 'ok', videos: inOrder(videos, query.order).slice(0, SHOW), leftOut, checkedAt }
}

// Coalesce simultaneous searches and bound upstream work per warm instance.
// Set a hard project quota in Google Cloud as well. Instances do not share memory.
export function videoSearch(request: RequestVideoData, clock = Date.now) {
  const cache = new Map<string, { expires: number; result: Promise<Result> }>()
  let starts: number[] = []
  return async (query: Query): Promise<Result> => {
    const now = clock()
    for (const [key, item] of Array.from(cache)) if (item.expires <= now) cache.delete(key)
    const key = JSON.stringify(query)
    const hit = cache.get(key)
    if (hit) return hit.result
    starts = starts.filter(time => time > now - 3600000)
    if (starts.length >= 12) return unavailable('limited')
    starts.push(now)
    const result = findVideos(query, request, new Date(now)).catch(() => {
      cache.delete(key)
      return unavailable('unavailable')
    })
    cache.set(key, { expires: now + 1800000, result })
    return result
  }
}

const search = videoSearch(async (endpoint, params) => {
  const response = await fetch('https://www.googleapis.com/youtube/v3/' + endpoint + '?' + params, {
    headers: { 'X-Goog-Api-Key': process.env.YOUTUBE_API_KEY!.trim(), Accept: 'application/json' },
    signal: AbortSignal.timeout(4000), cache: 'no-store', redirect: 'error',
  })
  if (!response.ok) throw Error('Video service unavailable')
  return response.json()
})

export function lookupVideos(query: Query) {
  return process.env.YOUTUBE_API_KEY?.trim() ? search(query) : unavailable('unconfigured')
}
