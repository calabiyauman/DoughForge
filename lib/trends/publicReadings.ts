import type { collectTrendsWithMomentum, holidayReport } from './momentumApi'
import type { LocalPlan } from './localPlan'
import type { planningCalendar } from './planner'
import type { library } from './videoLibrary'
import type { options } from './videos'

// The public trend feeds, for the signed-in workspace and the demo. They never carry a session
// or anything about a bakery, except the ZIP code and miles a visitor types to look up events.
export type TrendsFeed = Awaited<ReturnType<typeof collectTrendsWithMomentum>>
export type HolidayReport = Awaited<ReturnType<typeof holidayReport>>
export type BakingPosts = { loaded: number; total: number; asOf: string; tags: [string, number][] }
export type Video = {
  id: string; title: string; channel: string; published: string
  views?: string | null; likes?: string | null; comments?: string | null
}
export type VideoLibrary = {
  status: 'ok' | 'ready' | 'unconfigured' | 'limited' | 'unavailable'
  options: typeof options; library: typeof library; videos: Video[]; leftOut?: number; checkedAt?: string
}
export type VideoSearch = { category: string; topic: string; country: string; days: string; order: string }
export type RecentVideos = { videos: Video[]; available: number; total: number }

async function read<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, credentials: 'omit', signal: init.signal ?? AbortSignal.timeout(24_000) })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error || 'These readings aren’t available right now.')
  return data as T
}

export const readTrends = () => read<TrendsFeed>('/api/trends')
export const readBakingPosts = () => read<BakingPosts>('/api/bakery-discovery')
export const readHoliday = (id: string, signal: AbortSignal) => read<HolidayReport>(`/api/trends/planner?holiday=${encodeURIComponent(id)}`, { signal })
export const readCalendar = (timezone: string) => read<ReturnType<typeof planningCalendar>>(`/api/trends/planner?timezone=${encodeURIComponent(timezone)}`)
export const readVideoLibrary = () => read<VideoLibrary>('/api/trends/videos?library=1')
export const readVideoSearch = (search: VideoSearch) => read<VideoLibrary>(`/api/trends/videos?${new URLSearchParams(search)}`)
export const readRecentVideos = () => read<RecentVideos>('/api/trends/videos/recent')
export const readLocalPlan = (place: { zip: string; miles: number; stretch: number | null; timezone: string }) => read<LocalPlan>('/api/trends/events', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ zip: place.zip, miles: place.miles, stretch: place.stretch, enabled: true, timezone: place.timezone }),
})
