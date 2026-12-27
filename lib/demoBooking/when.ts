// Safe for the browser: no server imports here.

const DAY = 86_400_000
const clocks = new Map<string, Intl.DateTimeFormat>()

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 60) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

// What a clock on the wall shows at that moment, as if it were a UTC time.
function wallClock(at: number, timeZone: string): number {
  let clock = clocks.get(timeZone)
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    clocks.set(timeZone, clock)
  }
  const part = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, Number(value)]))
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second)
}

// The date there, such as 2027-01-04.
export function localDate(at: Date | number, timeZone: string): string {
  return new Date(wallClock(Number(at), timeZone)).toISOString().slice(0, 10)
}

// The moment a clock there shows this date and time. When clocks go back a time happens twice,
// and this is the first. When they go forward a time is skipped, and `skipped` is true.
export function zonedTime(date: string, time: string, timeZone: string): { at: number; skipped: boolean } {
  const wanted = Date.parse(`${date}T${time}:00Z`)
  const offset = (near: number) => wallClock(near, timeZone) - near
  const candidates = [wanted - offset(wanted - DAY), wanted - offset(wanted + DAY)]
  const matching = candidates.filter(at => wallClock(at, timeZone) === wanted)
  return matching.length ? { at: Math.min(...matching), skipped: false } : { at: Math.max(...candidates), skipped: true }
}

export function showDay(at: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(at))
}

// With the zone, because the visitor and the owner can be in different ones.
export function showTimeOfDay(at: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(at))
}

export function showWhen(at: string | Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(at))
  return `${day} at ${showTimeOfDay(at, timeZone)}`
}

// Such as "Eastern Time".
export function zoneName(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longGeneric' }).formatToParts(new Date())
  return parts.find(({ type }) => type === 'timeZoneName')?.value ?? timeZone
}
