import { library } from '@/lib/trends/videoLibrary'
import { lookupVideos, options, parseVideoQuery } from '@/lib/trends/videos'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  // Browsing the library must never consume a YouTube search.
  if (params.get('library') === '1' && Array.from(params).length === 1) {
    const status = process.env.YOUTUBE_API_KEY?.trim() ? 'ready' : 'unconfigured'
    return Response.json({ status, options, library, videos: [] }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const query = parseVideoQuery(params)
  if (!query) return Response.json({ error: 'Unknown video filter.' }, { status: 400 })
  const result = await lookupVideos(query)
  const cache = result.status === 'ok' ? 'public, max-age=60, s-maxage=900' : 'no-store'
  return Response.json({ ...result, options, query, library }, { headers: { 'Cache-Control': cache } })
}
