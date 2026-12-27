import { localCalendar } from '@/lib/trends/eventCache'
import { localPlan } from '@/lib/trends/localPlan'
import { preferences } from '@/lib/trends/preferences'

const headers = { 'Cache-Control': 'private, no-store' }

export async function POST(request: Request) {
  // Do not put location data in URLs, request logs or cross-site form submissions.
  if (request.headers.get('content-type') !== 'application/json' || Number(request.headers.get('content-length')) > 180) {
    return Response.json({ error: 'Expected a ZIP code.' }, { status: 400, headers })
  }
  const body = await request.json().catch(() => null)
  const events = preferences(body)
  if (!events?.enabled) {
    return Response.json({ error: 'Check ZIP, consent and travel limits.' }, { status: 400, headers })
  }
  try {
    const plan = await localPlan({ events, region: '' }, body.timezone, new Date(), localCalendar)
    if (!plan.area) return Response.json({ error: plan.notice }, { status: 503, headers })
    return Response.json(plan, { headers })
  } catch {
    return Response.json({ error: 'Local listings unavailable.' }, { status: 503, headers })
  }
}
