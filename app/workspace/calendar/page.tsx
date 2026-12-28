import { MarketingCalendar } from '@/components/workspace/marketing/MarketingCalendar'
import { Reminders } from '@/components/workspace/marketing/Reminders'
import { planningCalendar } from '@/lib/trends/planner'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function CalendarPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot: { bakery, campaigns, reminderAnswers } } = await openWorkspacePage('/workspace/calendar')
  const now = new Date()
  const today = calendarDateInTimeZone(now, bakery.timezone)
  return (
    <main id="main-content">
      <h1>Calendar</h1>
      <p>See what you plan to post and when. Choose a day to plan something for it. You post it yourself when the day comes.</p>
      <MarketingCalendar campaigns={campaigns} holidays={planningCalendar(now, bakery.timezone).events} today={today} />
      <section className="card" id="reminders">
        <h2>Reminders</h2>
        <Reminders campaigns={campaigns} answers={reminderAnswers} today={today} />
      </section>
    </main>
  )
}
