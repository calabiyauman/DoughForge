import { library } from '@/lib/trends/videoLibrary'
import { lookupVideos, options, parseVideoQuery } from '@/lib/trends/videos'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const query = parseVideoQuery(new URL(request.url).searchParams)
  if (!query) return Response.json({ error: 'Unknown video filter.' }, { status: 400 })
  const result = await lookupVideos(query)
  const cache = result.status === 'ok' ? 'public, max-age=60, s-maxage=900' : 'no-store'
  return Response.json({ ...result, options, query, library }, { headers: { 'Cache-Control': cache } })
}
