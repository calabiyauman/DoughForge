export function utcDay(now: Date, daysAgo: number): string {
  return new Date(now.getTime() - 86400000 * daysAgo).toISOString().slice(0, 10)
}

export function utcStamp(now: Date, daysAgo: number): string {
  return utcDay(now, daysAgo).split('-').join('')
}

export function addCalendarDays(isoDate: string, days: number): string {
  const date = new Date(isoDate + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.parse(fromIso + 'T12:00:00Z')
  const to = Date.parse(toIso + 'T12:00:00Z')
  return Math.round((to - from) / 86400000)
}

export function localIsoDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function trendWindows(now: Date) {
  const viewsEnd = utcDay(now, 2)
  const socialEnd = utcDay(now, 1)
  const viewsStart = utcDay(now, 29)
  const socialStart = utcDay(now, 6)
  return {
    viewsEnd,
    socialEnd,
    viewsStart,
    socialStart,
    viewsStampStart: utcStamp(now, 30),
    viewsStampEnd: utcStamp(now, 2),
    wikiDays: Array.from({ length: 28 }, (_, i) => utcStamp(now, 29 - i)),
    socialDays: Array.from({ length: 6 }, (_, i) => utcDay(now, 6 - i)),
  }
}
