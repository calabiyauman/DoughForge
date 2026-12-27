import type { JsonFetcher } from './types'

export const TRENDS_USER_AGENT = 'DoughForgeBakeryTrends/1.0 (https://www.doughforge.com/)'

// Replies from this host hold people's posts and account details. Only the
// summary built from them is kept, so the raw reply must not reach the disk cache.
const UNCACHED_HOST = 'api.bsky.app'

export const defaultFetchJson: JsonFetcher = async (url, timeoutMs = 4200) => {
  const init: RequestInit & { next?: { revalidate: number } } = {
    headers: {
      'User-Agent': TRENDS_USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
    ...(new URL(url).hostname === UNCACHED_HOST ? { cache: 'no-store' } : { next: { revalidate: 14400 } }),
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
