import { localIsoDate } from '@/lib/trends/dates'
import { backgroundEnabled, runDueScans } from '@/lib/trends/eventCache'
import { isScheduledRequest } from '@/lib/trends/eventSchedule'
import { BAKERY_TIMEZONE } from '@/lib/trends/seasonal'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!isScheduledRequest(request, process.env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 })
  }
  if (!backgroundEnabled()) return new Response('Event cache unavailable', { status: 503 })
  const result = await runDueScans(localIsoDate(new Date(), BAKERY_TIMEZONE))
  return Response.json(result, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
