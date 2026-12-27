import type { EventPreferences } from '@/lib/workspace/types'

export const stateCodes = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' ')

export function usRegion(value: string) {
  const code = value.trim().toUpperCase()
  return stateCodes.includes(code) ? code : ''
}

export function validZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export function preferences(raw: unknown): EventPreferences | undefined {
  if (!raw || typeof raw !== 'object') return
  const { zip, miles, stretch, enabled } = raw as Record<string, unknown>
  if (typeof enabled !== 'boolean' || typeof zip !== 'string' ||
      ((enabled || zip) && !/^\d{5}$/.test(zip)) ||
      typeof miles !== 'number' || !Number.isInteger(miles) || miles < 1 || miles > 200 ||
      (stretch != null && (typeof stretch !== 'number' || !Number.isInteger(stretch) || stretch <= miles || stretch > 200))) return
  return { zip, miles, stretch: stretch ?? null, enabled }
}
