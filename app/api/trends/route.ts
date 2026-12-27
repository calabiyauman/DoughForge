import { trendsCacheControl } from '@/lib/trends/collect'
import { collectTrendsWithMomentum } from '@/lib/trends/momentumApi'

export const dynamic = 'force-dynamic'

export async function GET() {
  const payload = await collectTrendsWithMomentum(new Date())
  const partial = payload.rows.some(row => row.momentum[7].sources.some(s => s.now === null))
  return Response.json(payload, { headers: { 'Cache-Control': partial ? 'public, s-maxage=60' : trendsCacheControl(payload) } })
}
