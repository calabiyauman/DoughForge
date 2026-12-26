import type { JsonFetcher } from './types'

export const TRENDS_USER_AGENT = 'DoughForgeBakeryTrends/1.0 (https://www.doughforge.com/)'

export const defaultFetchJson: JsonFetcher = async (url, timeoutMs = 4200) => {
  const init: RequestInit & { next?: { revalidate: number } } = {
    headers: {
      'User-Agent': TRENDS_USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
    next: { revalidate: 14400 },
  }
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

export function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null
}

export function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}
