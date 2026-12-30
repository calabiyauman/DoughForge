import { addCalendarDays } from '@/lib/trends/dates'
import type { PickupReminderKind } from './types'

// A scheduler may run repeatedly within the hour. The email log prevents duplicates.
export function duePickupReminder(now: Date, timeZone: string): { date: string; kind: PickupReminderKind } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
    const get = (type: string) => parts.find(part => part.type === type)?.value || ''
    const date = `${get('year')}-${get('month')}-${get('day')}`
    if (get('hour') === '12') return { date: addCalendarDays(date, 1), kind: 'pickup_reminder_before' }
    if (get('hour') === '08') return { date, kind: 'pickup_reminder_day' }
  } catch { /* Invalid bakery time zones do not trigger a message. */ }
  return null
}
