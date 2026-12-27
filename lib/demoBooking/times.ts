import type { DemoSettings } from './types'
import { localDate, zonedTime } from './when'

export interface Busy { start: Date; end: Date }

const MINUTE = 60_000
const DAY = 86_400_000

export function overlaps(start: number, end: number, busy: readonly Busy[], gap = 0): boolean {
  return busy.some(taken => start < taken.end.getTime() + gap && end + gap > taken.start.getTime())
}

// Every start time a visitor may choose now, earliest first.
export function openTimes(settings: DemoSettings, busy: readonly Busy[], now: Date): Date[] {
  const { timeZone, hours, blocked } = settings
  const length = settings.lengthMinutes * MINUTE
  const gap = settings.gapMinutes * MINUTE
  const earliest = now.getTime() + settings.noticeHours * 60 * MINUTE
  const today = Date.parse(`${localDate(now, timeZone)}T00:00:00Z`)

  const times: number[] = []
  for (let ahead = 0; ahead <= settings.daysAhead; ahead++) {
    const day = new Date(today + ahead * DAY)
    const date = day.toISOString().slice(0, 10)
    if (blocked.some(({ from, to }) => from <= date && date <= to)) continue
    for (const { from, to } of hours.filter(entry => entry.day === day.getUTCDay())) {
      // Steps through real time, so a clock change inside these hours can't repeat or skip a demo.
      const close = zonedTime(date, to, timeZone).at
      for (let start = zonedTime(date, from, timeZone).at; start + length <= close; start += length + gap) {
        if (start >= earliest && !overlaps(start, start + length, busy, gap)) times.push(start)
      }
    }
  }
  return times.sort((a, b) => a - b).map(time => new Date(time))
}
