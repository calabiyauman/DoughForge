import { collectTrends, trendsCacheControl } from '@/lib/trends/collect'

export const dynamic = 'force-dynamic'

export async function GET() {
  const payload = await collectTrends()
  return Response.json(payload, { headers: { 'Cache-Control': trendsCacheControl(payload) } })
}
