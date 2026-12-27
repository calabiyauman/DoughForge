// "Tue, Dec 29", with the year when it isn't this year.
export function friendlyDate(value: string): string {
  if (!isCalendarDate(value)) return value
  const date = new Date(`${value}T00:00:00Z`)
  const year = date.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric'
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year, timeZone: 'UTC' })
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
