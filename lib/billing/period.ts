const DAY_MS = 24 * 60 * 60 * 1000

function utcParts(date: Date) {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() }
}

function daysInUtcMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

/** UTC monthly anniversary of the subscription start day. Short months keep the last day. */
export function anniversaryUtc(anchorIso: string, year: number, month: number): Date {
  const anchor = new Date(anchorIso)
  if (Number.isNaN(anchor.getTime())) throw new Error('Subscription start must be a valid date')
  const day = Math.min(anchor.getUTCDate(), daysInUtcMonth(year, month))
  return new Date(Date.UTC(year, month, day, anchor.getUTCHours(), anchor.getUTCMinutes(), anchor.getUTCSeconds(), anchor.getUTCMilliseconds()))
}

export function creditPeriodContaining(anchorIso: string, now: Date): { start: string; end: string } {
  const anchor = new Date(anchorIso)
  if (Number.isNaN(anchor.getTime()) || Number.isNaN(now.getTime())) throw new Error('Credit period needs valid dates')
  if (now.getTime() < anchor.getTime()) {
    return { start: anchor.toISOString(), end: nextAnniversary(anchorIso, anchor).toISOString() }
  }
  const { year, month } = utcParts(now)
  let start = anniversaryUtc(anchorIso, year, month)
  if (start.getTime() > now.getTime()) {
    const previous = month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }
    start = anniversaryUtc(anchorIso, previous.year, previous.month)
  }
  if (start.getTime() < anchor.getTime()) start = anchor
  return { start: start.toISOString(), end: nextAnniversary(anchorIso, start).toISOString() }
}

function nextAnniversary(anchorIso: string, start: Date): Date {
  const { year, month } = utcParts(start)
  const next = month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 }
  const end = anniversaryUtc(anchorIso, next.year, next.month)
  if (end.getTime() <= start.getTime()) return new Date(start.getTime() + DAY_MS)
  return end
}

export function periodHasEnded(periodEnd: string, now: Date): boolean {
  return now.getTime() >= new Date(periodEnd).getTime()
}
