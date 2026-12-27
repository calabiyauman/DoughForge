import { utcDay } from '@/lib/trends/dates'
import { holidayReport } from '@/lib/trends/momentumApi'
import { holidays, planningCalendar } from '@/lib/trends/planner'
import { vendorGuide } from '@/lib/trends/vendorGuide'
import { validZone } from '@/lib/trends/preferences'

// Only calendar IDs can become keys. Share concurrent requests on a cold cache.
type Report = Awaited<ReturnType<typeof holidayReport>>
const cache = new Map<string, { day: string; expires: number; report: Promise<Report> }>()

export async function GET(request: Request) {
  const now = new Date()
  const id = new URL(request.url).searchParams.get('holiday')
  if (id === null) {
    const zone = new URL(request.url).searchParams.get('timezone')
    const calendar = planningCalendar(now, validZone(zone) ? zone : 'UTC')
    return Response.json({ ...calendar, guide: vendorGuide(calendar.today) }, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' },
    })
  }
  const holiday = holidays.find(item => item.id === id)
  if (!holiday) return Response.json({ error: 'Choose a listed holiday.' }, { status: 400 })

  const day = utcDay(now, 0)
  let entry = cache.get(id)
  if (!entry || entry.day !== day || entry.expires <= now.getTime()) {
    entry = { day, expires: now.getTime() + 14400000, report: holidayReport(holiday, now) }
    cache.set(id, entry)
  }
  try {
    const report = await entry.report
    if (!report.complete) entry.expires = Math.min(entry.expires, now.getTime() + 60000)
    return Response.json(report, {
      headers: { 'Cache-Control': report.complete ? 'public, max-age=300, s-maxage=3600' : 'no-store' },
    })
  } catch (error) {
    cache.delete(id)
    throw error
  }
}
